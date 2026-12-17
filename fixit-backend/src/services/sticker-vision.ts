// Vision reading of a model sticker: prompt, response schema, validation, image
// encoding and mapping to the API response. Pure (no environment, network or
// logging), so the evaluation scripts in tests/vision-poc share it.
import sharp, { type SharpOptions } from 'sharp';
import { z } from 'zod';
import type { StickerField, StickerScanData } from '../types/ocr.dto.js';
import { findKnownBrands, normalizeBrandKey } from '../utils/manufacturerDomains.js';
import {
  isModelLabelText,
  MAX_STICKER_CANDIDATES,
  normalizeModelToken,
  safeField,
  stickerMessage,
} from './sticker-extraction.js';

/** Enough for the schema fields; also bounds the worst-case cost. */
export const VISION_MAX_COMPLETION_TOKENS = 700;
const VISION_MAX_LONG_EDGE = 2400;
const VISION_JPEG_QUALITY = 85;

// ---- Request -----------------------------------------------------------------

const text = z.string().max(300).nullable();
const legibility = z.enum(['clear', 'partial', 'unreadable']);

export const extractionSchema = z
  .object({
    brand: z.string().max(120).nullable(),
    brandEvidence: text,
    brandLegibility: legibility,
    modelNumber: z.string().max(80).nullable(),
    modelEvidence: text,
    modelLegibility: legibility,
    modelAlternatives: z.array(z.string().max(80)).max(3),
  })
  .strict();

export type Extraction = z.infer<typeof extractionSchema>;

const nullableString = { type: ['string', 'null'] };
const legibilityEnum = { type: 'string', enum: ['clear', 'partial', 'unreadable'] };
// Strict mode: every property required, no additional properties. Length limits
// are enforced locally by extractionSchema.
const properties = {
  brand: nullableString,
  brandEvidence: nullableString,
  brandLegibility: legibilityEnum,
  modelNumber: nullableString,
  modelEvidence: nullableString,
  modelLegibility: legibilityEnum,
  modelAlternatives: { type: 'array', items: { type: 'string' } },
};
export const RESPONSE_JSON_SCHEMA = {
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
};

export const PROMPT = `Read this appliance rating sticker. Transcribe visible text only.
- brand: the manufacturer brand printed on the sticker.
- modelNumber: the value printed beside the model label, with every character and suffix exactly as printed. If there are indoor/outdoor rows, use the general Model row.
- The photo may be tilted or the print small. Follow the model row along its slant and transcribe it one character at a time, keeping every letter, digit, hyphen and suffix in order. Look closely at look-alikes such as C/G, H/P, 1/I, 4/A and 0/O.
- brandEvidence / modelEvidence: the visible text you read it from, copied verbatim. modelEvidence must contain the printed model label followed by the value.
- Never infer from product knowledge, guess missing characters or silently correct ambiguous ones.
- Return null when a value cannot be read confidently.
- Never give a serial number, part number, barcode or QR content, date, phone number, address, Wi-Fi detail or electrical specification as the model.
- legibility: "clear" only if every character is unambiguous.
- modelAlternatives: at most 2 other readings, only if genuinely ambiguous, else empty.`;

export function buildVisionRequest(model: string, dataUrl: string) {
  return {
    model,
    temperature: 0,
    top_p: 1,
    stream: false as const,
    // No reasoning tokens: this is transcription.
    reasoning_effort: 'none' as const,
    max_completion_tokens: VISION_MAX_COMPLETION_TOKENS,
    response_format: {
      type: 'json_schema' as const,
      json_schema: { name: 'sticker_extraction', strict: true, schema: RESPONSE_JSON_SCHEMA },
    },
    messages: [
      {
        role: 'user' as const,
        content: [
          { type: 'text' as const, text: PROMPT },
          { type: 'image_url' as const, image_url: { url: dataUrl } },
        ],
      },
    ],
  };
}

/**
 * The JPEG that is sent: EXIF orientation applied, transparency flattened onto
 * white, at most 2400 px long edge without enlarging. Re-encoding drops all
 * metadata (EXIF, GPS). The input is only read.
 */
export function encodeVisionImage(input: string | Buffer, options?: SharpOptions) {
  return sharp(input, options)
    .rotate()
    .flatten({ background: '#ffffff' })
    .resize({ width: VISION_MAX_LONG_EDGE, height: VISION_MAX_LONG_EDGE, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: VISION_JPEG_QUALITY })
    .toBuffer({ resolveWithObject: true });
}

export const jpegDataUrl = (jpeg: Buffer) => `data:image/jpeg;base64,${jpeg.toString('base64')}`;

// ---- Validation --------------------------------------------------------------

export type FieldStatus = 'CONFIRMED' | 'UNCERTAIN' | 'REJECTED' | 'NONE';

export interface FieldResult {
  value: string | null;
  status: FieldStatus;
  reason: string | null;
}

export const normalize = (value: string) => value.normalize('NFKC').toUpperCase().replace(/\s+/g, ' ').trim();

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Where `value` appears as a whole token in `evidence` (both normalised), or -1. */
function groundedAt(value: string, evidence: string, boundary: string): number {
  const match = new RegExp(`(?<![${boundary}])${escape(value)}(?![${boundary}])`).exec(evidence);
  return match ? match.index : -1;
}

const NONE: FieldResult = { value: null, status: 'NONE', reason: null };
const rejected = (value: string, reason: string): FieldResult => ({ value, status: 'REJECTED', reason });
const uncertain = (value: string, reason: string): FieldResult => ({ value, status: 'UNCERTAIN', reason });

/** The reviewed-list entry whose own name is `value`, if any. */
const knownBrand = (value: string) =>
  findKnownBrands(value).find((match) => normalizeBrandKey(match.name) === normalizeBrandKey(value));

export function validateBrand(extraction: Extraction): FieldResult {
  if (extraction.brand === null) return NONE;
  const value = normalize(extraction.brand);
  if (!value) return NONE;
  if (!extraction.brandEvidence || groundedAt(value, normalize(extraction.brandEvidence), 'A-Z0-9') < 0) {
    return rejected(value, 'not in visible text');
  }
  if (extraction.brandLegibility !== 'clear') return uncertain(value, `legibility ${extraction.brandLegibility}`);
  if (!knownBrand(value)) return uncertain(value, 'brand not in the reviewed list');
  return { value, status: 'CONFIRMED', reason: null };
}

const IP_RATING = /^IP[X\d][X\d]\d?[A-Z]?$/;
const BRACKETED_SUFFIX = /^(.*[A-Z0-9])\(([A-Z0-9]{1,3})\)$/;
// A short revision or region suffix printed apart from the model ("AB1234C /02").
const SPACED_SUFFIX = /^(\S+) \/([A-Z0-9]{1,3})$/;
const UNIT_SUFFIX = /^(?:V|VAC|VDC|W|A|HZ|KW|MA|KG|MM|CM|ML|PA)$/;
const WORD = /^[A-Z0-9]+(?:[-/.][A-Z0-9]+)*$/;
const NON_MODEL_WORDS = new Set([
  'MODEL', 'TYPE', 'CLASS', 'SERIAL', 'PART', 'DATE', 'DOC', 'RATED', 'POWER', 'VOLTAGE', 'CURRENT', 'INPUT',
  'CAPACITY', 'REFRIGERANT', 'FREQUENCY', 'PRESSURE', 'WEIGHT', 'AIR', 'CONDITIONER', 'MADE', 'IN', 'TON',
]);
const OTHER_ID_LABEL = /(?<![A-Z])(?:S\/N|SN|SERIAL|P\/N|PN|PART|BARCODE|IMEI|D\.?O\.?C)(?![A-Z])/;

/** Why a string cannot be a model number, or null when its shape is acceptable. */
export function modelShapeProblem(raw: string): string | null {
  const value = normalize(raw);
  if (!/[A-Z]/.test(value) || !/\d/.test(value)) return 'not a mix of letters and digits';
  if (/\d{7,}/.test(value)) return 'looks like a serial or barcode';
  const spaced = SPACED_SUFFIX.exec(value);
  if (spaced && UNIT_SUFFIX.test(spaced[2])) return 'contains a unit';
  // The part before a spaced suffix is judged like a model printed on its own.
  const words = spaced ? [spaced[1]] : value.split(' ');
  if (words.length === 1) {
    if (IP_RATING.test(words[0])) return 'IP rating';
    const base = BRACKETED_SUFFIX.exec(words[0])?.[1] ?? words[0];
    if (IP_RATING.test(base)) return 'IP rating';
    return normalizeModelToken(base) === base ? null : 'specification, label or not a model token';
  }
  if (words.length > 4 || value.length > 30 || !/^[A-Z]{2,}$/.test(words[0])) return 'not a model name';
  const bad = words.some(
    (word) =>
      !WORD.test(word) ||
      NON_MODEL_WORDS.has(word) ||
      IP_RATING.test(word) ||
      // A unit or rating inside the name ("220V", "1.3KG", "R410A/1.3KG").
      (/\d/.test(word) && word.length >= 4 && /[A-Z]/.test(word) && normalizeModelToken(word) === null),
  );
  return bad ? 'contains a specification or generic word' : null;
}

export function validateModel(extraction: Extraction): FieldResult {
  if (extraction.modelNumber === null) return NONE;
  const value = normalize(extraction.modelNumber);
  if (!value) return NONE;
  const shape = modelShapeProblem(value);
  if (shape) return rejected(value, shape);
  const evidence = extraction.modelEvidence ? normalize(extraction.modelEvidence) : '';
  const at = groundedAt(value, evidence, 'A-Z0-9/\\-');
  if (at < 0) return rejected(value, 'not in visible text');
  const before = evidence.slice(0, at);
  if (OTHER_ID_LABEL.test(before)) return rejected(value, 'follows a serial, part or date label');
  if (extraction.modelLegibility !== 'clear') return uncertain(value, `legibility ${extraction.modelLegibility}`);
  if (extraction.modelAlternatives.some((other) => normalize(other) !== value)) return uncertain(value, 'model reported alternatives');
  if (!before.split(/[\s|]+/).some(isModelLabelText)) {
    return uncertain(value, 'no model label in the evidence');
  }
  return { value, status: 'CONFIRMED', reason: null };
}

// ---- Response ----------------------------------------------------------------

const notFound = (): StickerField => ({ value: null, status: 'NOT_FOUND', candidates: [] });
const suggestions = (candidates: string[]): StickerField =>
  candidates.length > 0 ? { value: null, status: 'UNCERTAIN', candidates } : notFound();

function brandField(extraction: Extraction): StickerField {
  const { value, status } = validateBrand(extraction);
  if (value === null || status === 'REJECTED') return notFound();
  // A known brand takes its reviewed spelling; any other stays as printed.
  const name = knownBrand(value)?.name ?? extraction.brand!.normalize('NFKC').replace(/\s+/g, ' ').trim();
  return safeField(
    status === 'CONFIRMED' ? { value: name, status: 'DETECTED', candidates: [name] } : suggestions([name]),
    'brand',
  );
}

/**
 * A vision model reading is only ever suggested: its quoted evidence comes from
 * the same model, so it cannot rule out a confident misread. Alternatives follow
 * the main reading, and are dropped with it when it is rejected.
 */
function modelField(extraction: Extraction): StickerField {
  const { value, status } = validateModel(extraction);
  if (value === null || status === 'REJECTED') return notFound();
  const others = extraction.modelAlternatives.map(normalize).filter((other) => modelShapeProblem(other) === null);
  const candidates = [...new Set([value, ...others])]
    // One unusable reading is left out rather than discarding the whole field.
    .filter((candidate) => safeField(suggestions([candidate]), 'modelNumber').status === 'UNCERTAIN')
    .slice(0, MAX_STICKER_CANDIDATES);
  return safeField(suggestions(candidates), 'modelNumber');
}

export function toStickerScanData(extraction: Extraction, options: { lowResolution: boolean }): StickerScanData {
  const brand = brandField(extraction);
  const modelNumber = modelField(extraction);
  return { brand, modelNumber, message: stickerMessage(brand, modelNumber, options.lowResolution) };
}
