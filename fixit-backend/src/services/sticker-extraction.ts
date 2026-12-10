import { z } from 'zod';
import type { StickerField, StickerScanData } from '../types/ocr.dto.js';
import { findKnownBrands } from '../utils/manufacturerDomains.js';

// Pure brand/model extraction for model-sticker OCR. Input is the text and word
// boxes of several independent OCR passes over differently preprocessed copies
// of the same photo; output is an advisory per-field result. No engine, file or
// network access here, so every rule is unit-testable.
//
// Trust rules:
// - Nothing is inferred. The brand must literally appear as a known brand name;
//   the model must be the token printed next to a model label.
// - No character is ever corrected (0/O, 1/I, 5/S, 8/B, 6/G, "/" vs "I" ...).
//   Passes that read the same printed value differently make it UNCERTAIN.
// - DETECTED needs at least two agreeing passes and no conflicting reading.

export interface OcrBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrWord {
  text: string;
  confidence: number;
  bbox: OcrBox;
}

/** How a pass was produced. Used to require agreement across different pipelines. */
export interface OcrPassProfile {
  /** Tesseract page segmentation: sparse text (11) or automatic (3). */
  layout: 'sparse' | 'auto';
  /** Whether the image was binarised (thresholded) before OCR. */
  binarized: boolean;
}

export interface OcrPass {
  text: string;
  words: OcrWord[];
  profile: OcrPassProfile;
}

export const MAX_STICKER_CANDIDATES = 3;

// DETECTED rule (applies to brand and model alike). All passes come from the
// same photo, so they are CORRELATED: agreement can only rule out pass-specific
// misreads, never a misread that every pass shares. A field is DETECTED only if:
//   1. exactly one distinct value was read (any other full reading, e.g. a
//      5/S or "/"-dropped variant, makes it UNCERTAIN);
//   2. at least MIN_SUPPORTING_PASSES passes read it;
//   3. it was read by at least MIN_SUPPORT_SHARE of the passes that read
//      anything for the field, and by at least half of all passes that ran;
//   4. supporting passes include both layouts and both binarised and
//      non-binarised images, so no single preprocessing path decides alone.
// Tesseract's word/symbol confidences are not used: on real sticker photos
// they were high for wrong characters and low for correct ones.
// Everything else with a reading is UNCERTAIN. DETECTED stays advisory.
export const MIN_SUPPORTING_PASSES = 4;
export const MIN_SUPPORT_SHARE = 0.75;
const BRAND_MAX = 120; // createSessionSchema brand limit
const MODEL_MAX = 80; // createSessionSchema modelNumber limit
const MODEL_MIN_LENGTH = 4;
const MODEL_MAX_LENGTH = 30;
const MAX_FILLER_WORDS = 3;

export function labelKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9/]/g, '');
}

// Words that introduce a model identifier (English/French/German/Spanish/Italian forms).
export const MODEL_LABELS: ReadonlySet<string> = new Set([
  'MODEL', 'MODELE', 'MODELL', 'MODELO', 'MODELLO', 'MOD', 'MODELNO', 'MODELNR', 'MODELNUMBER',
  'MODELCODE', 'MODELNAME', 'MODNO', 'MODNR', 'M/N', 'TYPE', 'TYP', 'TIPO',
]);
// Words that introduce a different identifier; never read as the model.
const OTHER_ID_LABELS = new Set([
  'S/N', 'SN', 'SERIAL', 'SERIALNO', 'SERIALNUMBER', 'SER', 'SERNO', 'SERIE', 'SERIENNR',
  'P/N', 'PN', 'PART', 'PARTNO', 'ENR', 'E-NR', 'FD', 'PNC', 'IMEI', 'BARCODE',
]);
// Label continuations and punctuation that may sit between a label and its value.
const FILLER_WORDS = new Set(['CODE', 'NAME', 'NO', 'NR', 'NUMBER', 'NUM', 'DE', 'DU', 'DEL', 'N', 'NO.', '']);
// Punctuation that can glue a label to its value in one OCR token ("MODEL:AB123").
const GLUE_SEPARATORS = /[:.#]+/g;

const isModelLabel = (word: OcrWord) => MODEL_LABELS.has(labelKey(word.text));
const isOtherIdLabel = (word: OcrWord) => OTHER_ID_LABELS.has(labelKey(word.text));
const isFiller = (word: OcrWord) => FILLER_WORDS.has(labelKey(word.text)) || isModelLabel(word);

/**
 * The model-number reading of one OCR token, or null when it does not look like
 * a model identifier. Only edge punctuation is trimmed and letters upper-cased;
 * characters are never substituted.
 */
export function normalizeModelToken(raw: string): string | null {
  const token = raw
    .normalize('NFKC')
    .toUpperCase()
    .replace(/^[^A-Z0-9]+|[^A-Z0-9]+$/g, '');
  if (token.length < MODEL_MIN_LENGTH || token.length > MODEL_MAX_LENGTH) return null;
  if (!/^[A-Z0-9][A-Z0-9\-/._]*$/.test(token)) return null;
  // Model identifiers mix letters and digits; this also excludes words and
  // phone numbers.
  if (!/[A-Z]/.test(token) || !/[0-9]/.test(token)) return null;
  if (MODEL_LABELS.has(labelKey(token)) || OTHER_ID_LABELS.has(labelKey(token))) return null;
  return token;
}

const height = (box: OcrBox) => Math.max(1, box.y1 - box.y0);

function verticalOverlap(a: OcrBox, b: OcrBox): number {
  return Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
}

function sameRow(label: OcrBox, word: OcrBox): boolean {
  return verticalOverlap(label, word) >= 0.5 * Math.min(height(label), height(word));
}

/** Reads the first value after a label, skipping label continuations. */
function valueAfter(sequence: OcrWord[]): string | null {
  let skipped = 0;
  for (const word of sequence) {
    if (isOtherIdLabel(word)) return null;
    const value = normalizeModelToken(word.text);
    if (value) return value;
    if (!isFiller(word) || ++skipped > MAX_FILLER_WORDS) return null;
  }
  return null;
}

/**
 * The value of a token that holds both a model label and its value. The label is
 * the LONGEST known prefix ending at a separator, so "Model.No:WW90" splits
 * after "Model.No". A token without a separator is never split.
 */
function gluedValue(text: string): string | null {
  let rest: string | null = null;
  for (const separator of text.matchAll(GLUE_SEPARATORS)) {
    if (MODEL_LABELS.has(labelKey(text.slice(0, separator.index)))) {
      rest = text.slice(separator.index + separator[0].length);
    }
  }
  if (rest === null) return null;
  // "MODEL.SERNO.X123" carries a serial number, not a model.
  const [head] = rest.split(GLUE_SEPARATORS);
  if (OTHER_ID_LABELS.has(labelKey(head))) return null;
  return normalizeModelToken(rest);
}

/** Distinct model readings in one pass: values glued to, to the right of, or directly below a model label. */
export function modelReadingsFromPass(pass: OcrPass): string[] {
  const readings = new Set<string>();
  const words = pass.words.filter((word) => word.text.trim() !== '');

  for (const label of words) {
    const glued = gluedValue(label.text);
    if (glued) readings.add(glued);
    if (!isModelLabel(label)) continue;
    const h = height(label.bbox);

    const right = words
      .filter((w) => w !== label && w.bbox.x0 >= label.bbox.x1 - h * 0.5 && sameRow(label.bbox, w.bbox))
      .sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const rightValue = valueAfter(right);
    if (rightValue) {
      readings.add(rightValue);
      continue;
    }

    // Value printed under the label: the leftmost word of the next row that
    // starts within the label's horizontal span.
    const below = words
      .filter(
        (w) =>
          w !== label &&
          w.bbox.y0 >= label.bbox.y1 - h * 0.25 &&
          w.bbox.y0 - label.bbox.y1 <= h * 1.5 &&
          w.bbox.x0 >= label.bbox.x0 - h &&
          w.bbox.x0 <= label.bbox.x1 + h,
      )
      .sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
    const first = below[0];
    const belowValue = first && !isOtherIdLabel(first) ? normalizeModelToken(first.text) : null;
    if (belowValue) readings.add(belowValue);
  }
  return [...readings];
}

/** Known brand names printed anywhere on the sticker in one pass. */
export function brandReadingsFromPass(pass: OcrPass): string[] {
  return findKnownBrands(pass.text).map((match) => match.name);
}

const NOT_FOUND: StickerField = { value: null, status: 'NOT_FOUND', candidates: [] };

export interface PassReadings {
  readings: string[];
  profile: OcrPassProfile;
}

function coversAllPipelines(profiles: OcrPassProfile[]): boolean {
  const has = (test: (p: OcrPassProfile) => boolean) => profiles.some(test);
  return has((p) => p.layout === 'sparse') && has((p) => p.layout === 'auto') && has((p) => p.binarized) && has((p) => !p.binarized);
}

/**
 * Combines per-pass readings into one field using the DETECTED rule above.
 * A reading fully contained in a longer one (a truncated read such as "RT21M6"
 * of "RT21M6215SG/AA") is not a separate value unless it was read at least as
 * often; it never supports the longer value, but its pass still counts in the
 * denominator of rule 3.
 */
export function aggregateReadings(perPass: PassReadings[]): StickerField {
  const supporters = new Map<string, OcrPassProfile[]>();
  for (const { readings, profile } of perPass) {
    for (const reading of new Set(readings)) supporters.set(reading, [...(supporters.get(reading) ?? []), profile]);
  }
  const votes = (reading: string) => supporters.get(reading)?.length ?? 0;
  const all = [...supporters.keys()];

  const distinct = all.filter(
    (reading) => !all.some((other) => other !== reading && other.includes(reading) && votes(other) > votes(reading)),
  );
  if (distinct.length === 0) return NOT_FOUND;

  const ranked = distinct.sort((a, b) => votes(b) - votes(a) || b.length - a.length || a.localeCompare(b));
  const [top] = ranked;
  const passesWithReadings = perPass.filter((pass) => pass.readings.length > 0).length;
  const support = votes(top);
  const detected =
    ranked.length === 1 &&
    support >= MIN_SUPPORTING_PASSES &&
    support >= MIN_SUPPORT_SHARE * passesWithReadings &&
    support * 2 >= perPass.length &&
    coversAllPipelines(supporters.get(top) ?? []);

  return detected
    ? { value: top, status: 'DETECTED', candidates: [top] }
    : { value: null, status: 'UNCERTAIN', candidates: ranked.slice(0, MAX_STICKER_CANDIDATES) };
}

export const RETAKE_MESSAGE =
  "We couldn't read the brand or model number in this photo. Try again closer to the sticker, in good light and without glare, or enter the details yourself.";
export const UNCERTAIN_MESSAGE =
  'Some details were hard to read. Pick a suggestion only if it matches your sticker exactly, or type it yourself.';
export const PARTIAL_MESSAGE =
  'We could only read part of the sticker. Check what we found and fill in the rest yourself.';
const SMALL_IMAGE_HINT = ' A closer, larger photo usually reads better.';

export function stickerMessage(brand: StickerField, model: StickerField, lowResolution: boolean): string | null {
  let message: string | null;
  if (brand.status === 'NOT_FOUND' && model.status === 'NOT_FOUND') message = RETAKE_MESSAGE;
  else if (brand.status === 'UNCERTAIN' || model.status === 'UNCERTAIN') message = UNCERTAIN_MESSAGE;
  else if (brand.status === 'NOT_FOUND' || model.status === 'NOT_FOUND') message = PARTIAL_MESSAGE;
  else message = null;
  // Image quality is advisory only; it never blocks or changes a field.
  if (message && message !== RETAKE_MESSAGE && lowResolution) message += SMALL_IMAGE_HINT;
  return message;
}

const NO_CONTROL = /^[^\u0000-\u001F\u007F-\u009F]*$/;
const brandText = z.string().min(1).max(BRAND_MAX).regex(NO_CONTROL);
const modelText = z.string().min(1).max(MODEL_MAX).regex(/^[A-Z0-9][A-Z0-9\-/._ ]*$/);

function fieldSchema(text: z.ZodString) {
  return z
    .object({
      value: text.nullable(),
      status: z.enum(['DETECTED', 'UNCERTAIN', 'NOT_FOUND']),
      candidates: z.array(text).max(MAX_STICKER_CANDIDATES),
    })
    .strict()
    .refine(
      (field) =>
        field.status === 'DETECTED'
          ? field.value !== null && field.candidates.length === 1 && field.candidates[0] === field.value
          : field.value === null && (field.status === 'NOT_FOUND') === (field.candidates.length === 0),
      { message: 'inconsistent sticker field' },
    );
}

const brandFieldSchema = fieldSchema(brandText);
const modelFieldSchema = fieldSchema(modelText);

/** Any field that fails validation becomes NOT_FOUND instead of being trimmed or repaired. */
export function safeField(field: StickerField, kind: 'brand' | 'modelNumber'): StickerField {
  const schema = kind === 'brand' ? brandFieldSchema : modelFieldSchema;
  return schema.safeParse(field).success ? field : NOT_FOUND;
}

/** Builds the validated response from the passes of one photo. */
export function extractStickerData(passes: OcrPass[], options: { lowResolution: boolean }): StickerScanData {
  const brand = safeField(
    aggregateReadings(passes.map((pass) => ({ readings: brandReadingsFromPass(pass), profile: pass.profile }))),
    'brand',
  );
  const modelNumber = safeField(
    aggregateReadings(passes.map((pass) => ({ readings: modelReadingsFromPass(pass), profile: pass.profile }))),
    'modelNumber',
  );
  return { brand, modelNumber, message: stickerMessage(brand, modelNumber, options.lowResolution) };
}
