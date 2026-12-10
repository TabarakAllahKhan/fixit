import { labelKey, MODEL_LABELS, type OcrBox, type OcrWord } from './sticker-extraction.js';

// Pure geometry for finding the printed sticker inside a distant photo, so that
// region can be re-read at a higher resolution. Input is the word boxes of one
// low-resolution "locator" OCR pass; output is a crop of the source image, or
// null when the full frame should be read instead. No image, engine or file
// access here.
//
// OCR confidence is used only to locate the crop. It says nothing about whether
// a brand or model reading is correct.

export interface ImageSize {
  width: number;
  height: number;
}

export interface StickerTextRegion {
  /** Padded text region, in locator pixels. */
  box: OcrBox;
  /** Median height of the qualifying words, in locator pixels. */
  medianHeight: number;
}

export interface CropPlan {
  /** Region to extract, in whole source pixels. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** Long edge to resize the extracted region to. */
  outputLongEdge: number;
}

const MIN_WORD_ALPHANUMERICS = 2;
const MIN_WORD_CONFIDENCE = 50;
const MIN_QUALIFYING_WORDS = 3;
/** Text at least this tall in the locator image is already readable there. */
const READABLE_TEXT_HEIGHT = 16;
const MAX_HEIGHT_RATIO = 3;
/** Space kept below a model label for a value printed under it, in label heights. */
const BELOW_LABEL_HEIGHTS = 1.5;
/** Padding on each side of the region, in median word heights. */
const PADDING_HEIGHTS = 2;
const MIN_CROP_SIDE = 96;
const MAX_CROP_AREA_SHARE = 0.85;
const TARGET_TEXT_HEIGHT = 32;
const MAX_UPSCALE = 3;
/** A crop must show text this much larger than the largest full-frame variant does. */
const MIN_UPSCALE = 1.25;
const FULL_FRAME_LONG_EDGE = 1400;
export const MAX_CROP_LONG_EDGE = 2400;

const isValidBox = ({ x0, y0, x1, y1 }: OcrBox) => [x0, y0, x1, y1].every(Number.isFinite) && x1 > x0 && y1 > y0;
const isValidSize = ({ width, height }: ImageSize) => Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
const boxHeight = (word: OcrWord) => word.bbox.y1 - word.bbox.y0;
const hasEnoughCharacters = (word: OcrWord) => (word.text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= MIN_WORD_ALPHANUMERICS;

/** Whether a pass read anything word-like, at any confidence. Decides if a crop is worth continuing. */
export function hasReadableWord(words: OcrWord[]): boolean {
  return words.some(hasEnoughCharacters);
}

/** Words reliable enough to show where the printed text is. */
export function qualifyingWords(words: OcrWord[]): OcrWord[] {
  return words.filter((word) => isValidBox(word.bbox) && word.confidence >= MIN_WORD_CONFIDENCE && hasEnoughCharacters(word));
}

/** Whether a pass found too few reliable words to show where the text is. */
export function lacksLocatingWords(words: OcrWord[]): boolean {
  return qualifyingWords(words).length < MIN_QUALIFYING_WORDS;
}

/** Median box height, or null for no words. */
export function medianHeight(words: OcrWord[]): number | null {
  if (words.length === 0) return null;
  const heights = words.map(boxHeight).sort((a, b) => a - b);
  const middle = Math.floor(heights.length / 2);
  return heights.length % 2 === 1 ? heights[middle] : (heights[middle - 1] + heights[middle]) / 2;
}

/** Limits a box to the image. Null when nothing of it remains or the input is not a box. */
export function clampBox(box: OcrBox, size: ImageSize): OcrBox | null {
  if (!isValidSize(size) || !isValidBox(box)) return null;
  const clamped = {
    x0: Math.max(0, box.x0),
    y0: Math.max(0, box.y0),
    x1: Math.min(size.width, box.x1),
    y1: Math.min(size.height, box.y1),
  };
  return isValidBox(clamped) ? clamped : null;
}

/**
 * The region of the locator image that holds the sticker's printed text, or null
 * when cropping is not worthwhile: too few words, or text already large enough.
 */
export function locateStickerText(words: OcrWord[], locator: ImageSize): StickerTextRegion | null {
  if (lacksLocatingWords(words)) return null;
  const qualifying = qualifyingWords(words);
  const median = medianHeight(qualifying);
  if (median === null || median >= READABLE_TEXT_HEIGHT) return null;

  // Only oversized boxes are dropped. Position is not filtered: the outermost
  // line of a sticker is often the model row.
  const boxes = qualifying.filter((word) => boxHeight(word) <= MAX_HEIGHT_RATIO * median).map((word) => word.bbox);
  if (boxes.length === 0) return null;
  // A model label marks where the value is, even if the value itself was not
  // read: keep the rest of its row and the line below it. Any confidence counts.
  for (const { text, bbox } of words) {
    if (!isValidBox(bbox) || !MODEL_LABELS.has(labelKey(text))) continue;
    boxes.push({ x0: bbox.x0, y0: bbox.y0, x1: locator.width, y1: bbox.y1 + BELOW_LABEL_HEIGHTS * (bbox.y1 - bbox.y0) });
  }

  const padding = PADDING_HEIGHTS * median;
  const box = clampBox(
    {
      x0: Math.min(...boxes.map((b) => b.x0)) - padding,
      y0: Math.min(...boxes.map((b) => b.y0)) - padding,
      x1: Math.max(...boxes.map((b) => b.x1)) + padding,
      y1: Math.max(...boxes.map((b) => b.y1)) + padding,
    },
    locator,
  );
  return box ? { box, medianHeight: median } : null;
}

/**
 * Converts a box between two sizes of the same (equally oriented) image. X and Y
 * scale independently, because resizing rounds each side separately. The result
 * is in whole pixels and never smaller than the input region.
 */
export function mapBoxToSource(box: OcrBox, locator: ImageSize, source: ImageSize): OcrBox | null {
  if (!isValidSize(locator) || !isValidSize(source)) return null;
  // Multiply before dividing so exact results are not pushed to the next pixel.
  return clampBox(
    {
      x0: Math.floor((box.x0 * source.width) / locator.width),
      y0: Math.floor((box.y0 * source.height) / locator.height),
      x1: Math.ceil((box.x1 * source.width) / locator.width),
      y1: Math.ceil((box.y1 * source.height) / locator.height),
    },
    source,
  );
}

/** The crop to re-read at higher resolution, or null to keep reading the full frame. */
export function planCrop(words: OcrWord[], locator: ImageSize, source: ImageSize): CropPlan | null {
  const region = locateStickerText(words, locator);
  if (!region) return null;
  const box = mapBoxToSource(region.box, locator, source);
  if (!box) return null;

  const width = box.x1 - box.x0;
  const height = box.y1 - box.y0;
  if (width < MIN_CROP_SIDE || height < MIN_CROP_SIDE) return null;
  if (width * height > MAX_CROP_AREA_SHARE * source.width * source.height) return null;

  const textHeight = (region.medianHeight * source.height) / locator.height;
  const scale = Math.min(MAX_UPSCALE, Math.max(1, TARGET_TEXT_HEIGHT / textHeight));
  const longEdge = Math.max(width, height);
  const outputLongEdge = Math.min(Math.round(longEdge * scale), MAX_CROP_LONG_EDGE);
  // Measured against what the full-frame passes already see, not the source.
  const fullFrameScale = FULL_FRAME_LONG_EDGE / Math.max(source.width, source.height);
  if (outputLongEdge / longEdge / fullFrameScale < MIN_UPSCALE) return null;

  return { left: box.x0, top: box.y0, width, height, outputLongEdge };
}
