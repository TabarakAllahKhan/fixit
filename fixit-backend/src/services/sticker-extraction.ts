import { z } from 'zod';
import type { StickerField, StickerScanData } from '../types/ocr.dto.js';
import { findKnownBrands } from '../utils/manufacturerDomains.js';

// Pure brand/model extraction for model-sticker OCR. Input is the text and word
// boxes of several independent OCR passes over differently preprocessed copies
// of the same photo; output is an advisory per-field result. No engine, file or
// network access here, so every rule is unit-testable.
//
// Trust rules:
// - Nothing is inferred. The brand must literally appear as a known brand name,
//   or be printed after an explicit "Brand:" label (suggestion only). The model
//   must be printed next to a model label; one spread over several words is a
//   suggestion only.
// - Electrical ratings, measurements and refrigerant names are never a model.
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
  /** Read from the image with table lines removed. Used only for suggestions. */
  tableFallback?: boolean;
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
/**
 * Whether a token is a model label, alone or as a bilingual pair
 * ("MODEL/MODÈLE"): every part between slashes must be a label itself.
 */
export function isModelLabelText(raw: string): boolean {
  const key = labelKey(raw);
  if (MODEL_LABELS.has(key)) return true;
  const parts = key.split('/').filter(Boolean);
  return parts.length > 0 && parts.every((part) => MODEL_LABELS.has(part));
}
// Words that introduce a different identifier; never read as the model.
const OTHER_ID_LABELS = new Set([
  'S/N', 'SN', 'SERIAL', 'SERIALNO', 'SERIALNUMBER', 'SER', 'SERNO', 'SERIE', 'SERIENNR',
  'P/N', 'PN', 'PART', 'PARTNO', 'ENR', 'E-NR', 'FD', 'PNC', 'IMEI', 'BARCODE',
]);
// Label continuations and punctuation that may sit between a label and its value.
const FILLER_WORDS = new Set(['CODE', 'NAME', 'NO', 'NR', 'NUMBER', 'NUM', 'DE', 'DU', 'DEL', 'N', 'NO.', '']);
// Punctuation that can glue a label to its value in one OCR token ("MODEL:AB123").
const GLUE_SEPARATORS = /[:.#]+/g;

const isModelLabel = (word: OcrWord) => isModelLabelText(word.text);
const isOtherIdLabel = (word: OcrWord) => OTHER_ID_LABELS.has(labelKey(word.text));
const isFiller = (word: OcrWord) => FILLER_WORDS.has(labelKey(word.text)) || isModelLabel(word);

// Values that mix letters and digits like a model but are specifications:
// ratings ("220-240V", "18000BTU/H", "10.5KG/30KG", "7.6A"), refrigerants
// ("R410A/1.3KG") and protection classes ("IP24"). Amperes need a decimal
// point, because a whole number followed by "A" is a common model ending.
const RATING = String.raw`(?:\d+(?:[-./]\d+)*(?:V|VAC|VDC|HZ|W|KW|MA|KG|MM|CM|ML|BTU|BTU/H|RPM|PA|KPA|MPA|DB|PH)|\d+\.\d+A)`;
const SPECIFICATION = new RegExp(
  String.raw`^(?:${RATING}(?:[-/](?:${RATING}|\d+(?:\.\d+)?))*|R-?(?:22|32|134A|290|404A|407C|410A|600A)(?:/.*)?|IP[X\d]\d)$`,
);

// Toll-free service numbers spelled with letters ("1-800-SAMSUNG").
const TOLL_FREE_NUMBER = /^1[-.]8(?:00|33|44|55|66|77|88)[-.]/;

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
  // all-digit phone numbers.
  if (!/[A-Z]/.test(token) || !/[0-9]/.test(token)) return null;
  if (MODEL_LABELS.has(labelKey(token)) || OTHER_ID_LABELS.has(labelKey(token))) return null;
  if (SPECIFICATION.test(token) || TOLL_FREE_NUMBER.test(token)) return null;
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

// Multi-word models ("MONO 30 SL-I"): a word of capitals, then closely spaced
// words on the same row, the first of which carries a digit.
const MAX_MODEL_WORDS = 4;
/** Largest space between two words of one value, in text heights. */
const MAX_MODEL_WORD_GAP = 1;
const SERIES_WORD = /^[A-Z]{2,10}$/;
const MODEL_PART = /^[A-Z0-9]+(?:[-/.][A-Z0-9]+)*$/;
// Words and values that belong to a specification, not to a model name.
const SPEC_WORDS = new Set([
  'AC', 'DC', 'IP', 'CLASS', 'YEAR', 'DATE', 'RATED', 'POWER', 'INPUT', 'VOLT', 'VOLTS', 'MADE', 'SIZE', 'REV', 'VER',
  'GAS', 'CFC', 'HFC', 'HCFC',
]);
const UNIT = '(?:V|VAC|VDC|HZ|W|KW|MA|KG|MM|CM|ML|BTU|BTU/H|RPM|PA|KPA|MPA|DB)';
const MEASUREMENT = new RegExp(String.raw`^(?:${UNIT}|\d+(?:[-./]\d+)*${UNIT})$`);

const trimEdges = (text: string) => text.normalize('NFKC').replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');

/** The next word of the same value: on the same row as `previous` and close to its right. */
function nextInValue(previous: OcrWord, words: OcrWord[]): OcrWord | undefined {
  const h = height(previous.bbox);
  const gap = (word: OcrWord) => word.bbox.x0 - previous.bbox.x1;
  return words
    .filter(
      (word) =>
        word !== previous &&
        word.bbox.x0 > previous.bbox.x0 &&
        gap(word) >= -h * 0.5 &&
        gap(word) <= h * MAX_MODEL_WORD_GAP &&
        sameRow(previous.bbox, word.bbox),
    )
    .sort((a, b) => a.bbox.x0 - b.bbox.x0)[0];
}

/**
 * A model printed as several words after a label, or null. Any doubt (lower
 * case, a unit, another label, too many words) rejects the whole value rather
 * than returning part of it.
 */
function multiWordValueAfter(sequence: OcrWord[], words: OcrWord[]): string | null {
  const start = sequence.findIndex((word) => !isFiller(word));
  if (start < 0 || start > MAX_FILLER_WORDS) return null;

  const parts: string[] = [];
  for (let word: OcrWord | undefined = sequence[start]; word; word = nextInValue(word, words)) {
    const part = trimEdges(word.text);
    if (!part) break; // a stray mark such as a table border
    if (parts.length === MAX_MODEL_WORDS) return null;
    if (!MODEL_PART.test(part) || SPEC_WORDS.has(part) || MEASUREMENT.test(part)) return null;
    if (isModelLabel(word) || isOtherIdLabel(word)) return null;
    parts.push(part);
  }

  const [series, number] = parts;
  if (!number || !SERIES_WORD.test(series) || !/[0-9]/.test(number)) return null;
  const value = parts.join(' ');
  return value.length <= MODEL_MAX_LENGTH ? value : null;
}

/**
 * The value of a token that holds both a model label and its value. The label is
 * the LONGEST known prefix ending at a separator, so "Model.No:WW90" splits
 * after "Model.No". A token without a separator is never split.
 */
function gluedValue(text: string): string | null {
  let rest: string | null = null;
  for (const separator of text.matchAll(GLUE_SEPARATORS)) {
    if (isModelLabelText(text.slice(0, separator.index))) {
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
    const rightValue = valueAfter(right) ?? multiWordValueAfter(right, words);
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

// ---- Table fallback only -----------------------------------------------------
// Handling for ruled labels, applied only to passes read after table lines were
// removed, so it never changes what normal OCR reports:
// - rows that are still tilted are levelled before labels and values are paired;
// - "Model | Indoor | AB-123": a merged label cell with sub-labels;
// - a short bracketed suffix, "AB-123(04)";
// - a model name of several words, "Model | Coolmax Inverter 30".

const SUB_LABELS = new Set(['INDOOR', 'OUTDOOR']);
const BRACKETED_SUFFIX = /^(.*[A-Z0-9])\(([A-Z0-9]{1,3})\)$/;

/** Like normalizeModelToken, but also accepts a bracketed suffix. */
function tableModelToken(raw: string): string | null {
  const token = raw
    .normalize('NFKC')
    .toUpperCase()
    .replace(/^[^A-Z0-9]+|[^A-Z0-9)]+$/g, '');
  const bracketed = BRACKETED_SUFFIX.exec(token);
  if (!bracketed) return normalizeModelToken(raw);
  const [, base, suffix] = bracketed;
  // The part before the bracket must be a complete model token on its own.
  if (normalizeModelToken(base) !== base || MEASUREMENT.test(base)) return null;
  const value = `${base}(${suffix})`;
  return value.length <= MODEL_MAX_LENGTH ? value : null;
}

/** The value directly after an Indoor/Outdoor sub-label ("Unit" may sit between). */
function valueAfterSubLabel(sequence: OcrWord[]): string | null {
  for (const word of sequence) {
    if (isOtherIdLabel(word)) return null;
    const key = labelKey(word.text);
    if (key === '' || key === 'UNIT') continue;
    const value = tableModelToken(word.text);
    return value && !MEASUREMENT.test(value) ? value : null;
  }
  return null;
}

// A photo taken at an angle can stay tilted after deskewing, enough to put a
// value level with the NEXT row's label. The tilt is measured from neighbouring
// words, which are certainly on one line, and removed from the word boxes. Row
// matching itself keeps its normal tolerance.
const MIN_SLOPE_PAIRS = 5;
/** Steepest tilt that is corrected (about 11 degrees). */
const MAX_ROW_SLOPE = 0.2;

const centreX = (box: OcrBox) => (box.x0 + box.x1) / 2;
const centre = (box: OcrBox) => (box.y0 + box.y1) / 2;

/** Rise per pixel of the text lines: the median over pairs of adjacent words; 0 when there are too few. */
export function estimateRowSlope(words: OcrWord[]): number {
  const readable = words.filter((word) => /[A-Za-z0-9]{2}/.test(word.text));
  const slopes: number[] = [];
  for (const word of readable) {
    const next = nextInValue(word, readable);
    if (!next) continue;
    const [a, b] = [height(word.bbox), height(next.bbox)];
    if (Math.max(a, b) > 1.5 * Math.min(a, b)) continue;
    const slope = (centre(next.bbox) - centre(word.bbox)) / (centreX(next.bbox) - centreX(word.bbox));
    if (Math.abs(slope) <= MAX_ROW_SLOPE) slopes.push(slope);
  }
  if (slopes.length < MIN_SLOPE_PAIRS) return 0;
  slopes.sort((a, b) => a - b);
  return slopes[Math.floor(slopes.length / 2)];
}

function levelled(pass: OcrPass): OcrPass {
  const slope = estimateRowSlope(pass.words);
  if (slope === 0) return pass;
  const words = pass.words.map((word) => {
    const shift = slope * centreX(word.bbox);
    return { ...word, bbox: { ...word.bbox, y0: word.bbox.y0 - shift, y1: word.bbox.y1 - shift } };
  });
  return { ...pass, words };
}

const filledWords = (pass: OcrPass) => pass.words.filter((word) => word.text.trim() !== '');

/** Words on the anchor's row to its right, nearest first. */
function rightOf(anchor: OcrWord, words: OcrWord[]): OcrWord[] {
  return words
    .filter((w) => w !== anchor && w.bbox.x0 >= anchor.bbox.x1 - height(anchor.bbox) * 0.5 && sameRow(anchor.bbox, w.bbox))
    .sort((a, b) => a.bbox.x0 - b.bbox.x0);
}

/**
 * Model readings of a table-fallback pass that are a single token. Joined
 * readings are dropped here (leftovers of erased lines read as extra words);
 * see tableModelReadings for model names.
 */
export function tableModelReadingsFromPass(raw: OcrPass): string[] {
  const pass = levelled(raw);
  const readings = new Set(modelReadingsFromPass(pass).filter((reading) => !reading.includes(' ')));
  const words = filledWords(pass);

  for (const label of words.filter(isModelLabel)) {
    const h = height(label.bbox);

    const direct = rightOf(label, words).find((word) => !isFiller(word));
    const directValue = direct && !isOtherIdLabel(direct) ? tableModelToken(direct.text) : null;
    if (directValue) readings.add(directValue);

    // A label centred on a merged cell sits level with, or between, its sub-rows.
    const subLabels = words.filter(
      (w) =>
        SUB_LABELS.has(labelKey(w.text)) &&
        w.bbox.x0 >= label.bbox.x1 - h * 0.5 &&
        Math.abs(centre(w.bbox) - centre(label.bbox)) <= h * 1.5,
    );
    for (const subLabel of subLabels) {
      const value = valueAfterSubLabel(rightOf(subLabel, words));
      if (value) readings.add(value);
    }
  }
  return [...readings];
}

// A model name: one to three words, Capitalised or in capitals, then a short
// number ("Coolmax Inverter 30", "Coolmax 30-I"). Lower-case words are ordinary
// text or a misread, and description words belong to other cells of the label.
const MAX_NAME_WORDS = 3;
const NAME_WORD = /^(?:[A-Z][a-z]{2,11}|[A-Z]{3,12})$/;
const NAME_NUMBER = /^\d{1,4}[A-Z]{0,2}(?:-[A-Z0-9]{1,3})?$/;
const DESCRIPTION_WORDS = new Set([
  'AIR', 'CONDITIONER', 'SPLIT', 'UNIT', 'INDOOR', 'OUTDOOR', 'COOLING', 'HEATING', 'CAPACITY', 'REFRIGERANT',
  'CURRENT', 'VOLTAGE', 'FREQUENCY', 'PRESSURE', 'WEIGHT', 'SOURCE', 'SUPPLY', 'PHASE', 'NET', 'GROSS', 'MAX', 'MIN',
  'TOTAL', 'TON', 'THE', 'AND', 'FOR',
]);

/** The model name starting at the first non-filler word of `sequence`, or null. Any doubt rejects all of it. */
function modelNameAfter(sequence: OcrWord[], words: OcrWord[]): string | null {
  const names: string[] = [];
  for (let word = sequence.find((w) => !isFiller(w)); word; word = nextInValue(word, words)) {
    if (isModelLabel(word) || isOtherIdLabel(word)) return null;
    const part = trimEdges(word.text);
    const upper = part.toUpperCase();
    if (NAME_WORD.test(part)) {
      if (names.length === MAX_NAME_WORDS || SPEC_WORDS.has(upper) || DESCRIPTION_WORDS.has(upper)) return null;
      names.push(upper);
      continue;
    }
    if (names.length === 0 || !NAME_NUMBER.test(upper) || MEASUREMENT.test(upper)) return null;
    // The number ends the name: more text beside it means this is something else.
    const after = nextInValue(word, words);
    if (after && trimEdges(after.text)) return null;
    const value = [...names, upper].join(' ');
    return value.length <= MODEL_MAX_LENGTH ? value : null;
  }
  return null;
}

/** Model names printed on the same row as a model label in one table-fallback pass. */
function modelNamesFromPass(raw: OcrPass): string[] {
  const words = filledWords(levelled(raw));
  return words.filter(isModelLabel).flatMap((label) => modelNameAfter(rightOf(label, words), words) ?? []);
}

/** Pass text as upper-case words separated by single spaces, for whole-word searches. */
const wordsOfText = (text: string) => ` ${text.split(/\s+/).map((word) => trimEdges(word).toUpperCase()).filter(Boolean).join(' ')} `;

/**
 * The model readings of each table-fallback pass, in order. A model name counts
 * only when it follows a model label in at least one pass and at least two passes
 * read exactly the same words, because a name has no format that exposes a
 * misread character. The second pass need not have read the label.
 */
export function tableModelReadings(passes: OcrPass[]): string[][] {
  const texts = passes.map((pass) => wordsOfText(pass.text));
  const names = [...new Set(passes.flatMap(modelNamesFromPass))].filter(
    (name) => texts.filter((text) => text.includes(` ${name} `)).length >= 2,
  );
  return passes.map((pass, i) => [...tableModelReadingsFromPass(pass), ...names.filter((name) => texts[i].includes(` ${name} `))]);
}

/** Known brand names printed anywhere on the sticker in one pass. */
export function brandReadingsFromPass(pass: OcrPass): string[] {
  return findKnownBrands(pass.text).map((match) => match.name);
}

// A whole line of the form "Brand: Name". The colon and the single word are
// required, so ordinary text near the word "brand" is never taken as a name.
const LABELLED_BRAND = /^\s*brand(?:\s+name)?\s*:\s*([a-z][a-z&'-]{2,29})\s*$/i;
const NOT_A_BRAND = new Set(['NEW', 'NAME', 'MODEL', 'TYPE', 'NONE', 'SERIAL']);

/** Brand names printed after an explicit brand label, whether or not they are known. */
function labelledBrandsFromPass(pass: OcrPass): string[] {
  return pass.text.split('\n').flatMap((line) => {
    const name = LABELLED_BRAND.exec(line)?.[1];
    return name && !NOT_A_BRAND.has(name.toUpperCase()) ? [name] : [];
  });
}

const NOT_FOUND: StickerField = { value: null, status: 'NOT_FOUND', candidates: [] };

/** For readings that can be offered to the user but not trusted enough to prefill. */
function asSuggestion(field: StickerField): StickerField {
  return field.status === 'DETECTED' ? { value: null, status: 'UNCERTAIN', candidates: field.candidates } : field;
}

/**
 * A brand suggestion from the table-fallback passes, for when normal OCR read no
 * brand. A known brand is offered only when two passes each read it; aliases of
 * one manufacturer count as the same brand.
 */
function fallbackBrandSuggestion(passes: OcrPass[]): StickerField {
  const found = new Map<string, { name: string; passes: number }>();
  for (const pass of passes) {
    for (const { key, name } of findKnownBrands(pass.text)) {
      const entry = found.get(key);
      found.set(key, { name: entry?.name ?? name, passes: (entry?.passes ?? 0) + 1 });
    }
  }
  const candidates = [...found.values()]
    .filter((entry) => entry.passes >= 2)
    .map((entry) => entry.name)
    .slice(0, MAX_STICKER_CANDIDATES);
  return candidates.length > 0 ? { value: null, status: 'UNCERTAIN', candidates } : NOT_FOUND;
}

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
// Brackets are allowed only as one short suffix at the end ("AB-123(04)").
const modelText = z.string().min(1).max(MODEL_MAX).regex(/^[A-Z0-9][A-Z0-9\-/._ ]*(?:\([A-Z0-9]{1,3}\))?$/);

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
  // Table-fallback passes never vote with the normal ones: any brand or model
  // found by normal OCR is decided without them.
  const normal = passes.filter((pass) => !pass.tableFallback);
  const table = passes.filter((pass) => pass.tableFallback);
  const aggregate = (read: (pass: OcrPass) => string[], from: OcrPass[] = normal) =>
    aggregateReadings(from.map((pass) => ({ readings: read(pass), profile: pass.profile })));

  const known = aggregate(brandReadingsFromPass);
  let brandField = known.status === 'NOT_FOUND' ? asSuggestion(aggregate(labelledBrandsFromPass)) : known;
  if (brandField.status === 'NOT_FOUND') brandField = fallbackBrandSuggestion(table);
  const brand = safeField(brandField, 'brand');
  let model = aggregate(modelReadingsFromPass);
  // Only joined multi-word readings contain a space. Where such a value ends is
  // a judgement from word spacing, so the user always confirms it.
  if (model.value?.includes(' ')) model = asSuggestion(model);
  // Line removal can alter characters, so its readings are never prefilled.
  if (model.status === 'NOT_FOUND') {
    const readings = tableModelReadings(table);
    model = asSuggestion(aggregateReadings(table.map((pass, i) => ({ readings: readings[i], profile: pass.profile }))));
  }
  const modelNumber = safeField(model, 'modelNumber');
  return { brand, modelNumber, message: stickerMessage(brand, modelNumber, options.lowResolution) };
}
