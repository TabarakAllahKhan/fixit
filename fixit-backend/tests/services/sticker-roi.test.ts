// Pure sticker-region geometry. Synthetic word boxes only: no image, no
// Tesseract, no sharp.
import { describe, expect, it } from 'vitest';
import type { OcrWord } from '../../src/services/sticker-extraction.js';
import {
  clampBox,
  hasReadableWord,
  lacksLocatingWords,
  locateStickerText,
  mapBoxToSource,
  medianHeight,
  planCrop,
  qualifyingWords,
} from '../../src/services/sticker-roi.js';

function word(x: number, y: number, width = 60, height = 10, text = 'AB12', confidence = 90): OcrWord {
  return { text, confidence, bbox: { x0: x, y0: y, x1: x + width, y1: y + height } };
}

const LOCATOR = { width: 1000, height: 750 };
const SQUARE = { width: 1000, height: 1000 };
// Union (400,300)-(540,350); padded by 2 x median height 10.
const STICKER = [word(400, 300), word(480, 320), word(420, 340, 80)];
const STICKER_REGION = { x0: 380, y0: 280, x1: 560, y1: 370 };

describe('qualifyingWords', () => {
  it('needs two letters or digits and a confidence of at least 50', () => {
    const kept = [word(0, 0, 60, 10, 'AB', 50), word(0, 0, 60, 10, 'A1'), word(0, 0, 60, 10, '(Ré)')];
    const dropped = [
      word(0, 0, 60, 10, 'AB', 49.9),
      word(0, 0, 60, 10, 'A'),
      word(0, 0, 60, 10, 'A.'),
      word(0, 0, 60, 10, '--:'),
    ];
    expect(qualifyingWords([...kept, ...dropped])).toEqual(kept);
  });

  it('drops empty or non-finite boxes', () => {
    expect(qualifyingWords([word(0, 0, 0, 10), word(0, 0, 60, 0), word(Number.NaN, 0)])).toEqual([]);
  });
});

describe('lacksLocatingWords', () => {
  it('is true below three qualifying words', () => {
    expect(lacksLocatingWords(STICKER.slice(0, 2))).toBe(true);
    expect(lacksLocatingWords([...STICKER.slice(0, 2), word(0, 0, 60, 10, 'AB', 10)])).toBe(true);
    expect(lacksLocatingWords(STICKER)).toBe(false);
  });
});

describe('medianHeight', () => {
  const heights = (...values: number[]) => values.map((h) => word(0, 0, 60, h));

  it('takes the middle height, or the mean of the two middle ones', () => {
    expect(medianHeight(heights(30, 10, 12))).toBe(12);
    expect(medianHeight(heights(40, 10, 14, 12))).toBe(13);
  });

  it('is null for no words', () => {
    expect(medianHeight([])).toBeNull();
  });
});

describe('locateStickerText', () => {
  it('returns the padded union of every printed word', () => {
    expect(locateStickerText(STICKER, LOCATOR)).toEqual({ box: STICKER_REGION, medianHeight: 10 });
  });

  it('is null without enough qualifying words', () => {
    expect(locateStickerText([], LOCATOR)).toBeNull();
    expect(locateStickerText(STICKER.slice(0, 2), LOCATOR)).toBeNull();
    const unsure = word(420, 340, 80, 10, 'AB12', 20);
    expect(locateStickerText([...STICKER.slice(0, 2), unsure], LOCATOR)).toBeNull();
  });

  it('is null when the text is already at least 16 px tall', () => {
    const tall = (h: number) => [word(400, 300, 60, h), word(480, 320, 60, h), word(420, 340, 60, h)];
    expect(locateStickerText(tall(16), LOCATOR)).toBeNull();
    expect(locateStickerText(tall(15), LOCATOR)).not.toBeNull();
  });

  it('ignores a word more than three times the median height', () => {
    expect(locateStickerText([...STICKER, word(700, 500, 60, 31)], LOCATOR)?.box).toEqual(STICKER_REGION);
    expect(locateStickerText([...STICKER, word(700, 500, 60, 30)], LOCATOR)?.box.x1).toBe(780);
  });

  it('keeps the outermost words however many words there are', () => {
    const cluster = Array.from({ length: 38 }, () => word(400, 300));
    const words = [word(100, 100), ...cluster, word(700, 500)];
    expect(locateStickerText(words, LOCATOR)?.box).toEqual({ x0: 80, y0: 80, x1: 780, y1: 530 });
  });

  it('still ignores an oversized word at the edge when there are many words', () => {
    const cluster = Array.from({ length: 38 }, () => word(400, 300));
    const words = [...cluster, word(900, 700, 60, 31)];
    expect(locateStickerText(words, LOCATOR)?.box).toEqual({ x0: 380, y0: 280, x1: 480, y1: 330 });
  });

  it.each([90, 10])('extends a model label to the right edge and below (confidence %i)', (confidence) => {
    const label = word(400, 360, 50, 10, 'MODEL:', confidence);
    expect(locateStickerText([...STICKER, label], LOCATOR)?.box).toEqual({ x0: 380, y0: 280, x1: 1000, y1: 405 });
  });

  it('does not extend a serial label', () => {
    const label = word(400, 340, 50, 10, 'SERIAL', 10);
    expect(locateStickerText([...STICKER, label], LOCATOR)?.box).toEqual(STICKER_REGION);
  });

  it('clamps the padding to the image edges', () => {
    const corners = [word(5, 5), word(500, 300), word(935, 735)];
    expect(locateStickerText(corners, LOCATOR)?.box).toEqual({ x0: 0, y0: 0, x1: 1000, y1: 750 });
  });
});

describe('clampBox', () => {
  it('limits a box to the image', () => {
    expect(clampBox({ x0: -5, y0: -1, x1: 1200, y1: 800 }, LOCATOR)).toEqual({ x0: 0, y0: 0, x1: 1000, y1: 750 });
  });

  it('is null when nothing remains or the input is not a box', () => {
    expect(clampBox({ x0: 1001, y0: 0, x1: 1100, y1: 10 }, LOCATOR)).toBeNull();
    expect(clampBox({ x0: 10, y0: 10, x1: 10, y1: 20 }, LOCATOR)).toBeNull();
    expect(clampBox({ x0: Number.NaN, y0: 0, x1: 10, y1: 10 }, LOCATOR)).toBeNull();
    expect(clampBox({ x0: 0, y0: 0, x1: 10, y1: 10 }, { width: 0, height: 750 })).toBeNull();
  });
});

describe('mapBoxToSource', () => {
  const box = { x0: 100, y0: 200, x1: 300, y1: 600 };

  it('scales a landscape and a portrait image', () => {
    expect(mapBoxToSource(box, LOCATOR, { width: 2400, height: 1800 })).toEqual({ x0: 240, y0: 480, x1: 720, y1: 1440 });
    expect(mapBoxToSource(box, { width: 750, height: 1000 }, { width: 1800, height: 2400 })).toEqual({
      x0: 240,
      y0: 480,
      x1: 720,
      y1: 1440,
    });
  });

  it('scales X and Y independently', () => {
    expect(mapBoxToSource(box, LOCATOR, { width: 2000, height: 2250 })).toEqual({ x0: 200, y0: 600, x1: 600, y1: 1800 });
  });

  it('floors the starts and ceils the ends', () => {
    expect(mapBoxToSource({ x0: 3, y0: 5, x1: 7, y1: 9 }, SQUARE, { width: 1500, height: 1500 })).toEqual({
      x0: 4,
      y0: 7,
      x1: 11,
      y1: 14,
    });
  });

  it('shrinks coordinates when the source is smaller than the locator image', () => {
    expect(mapBoxToSource(STICKER_REGION, LOCATOR, { width: 600, height: 450 })).toEqual({
      x0: 228,
      y0: 168,
      x1: 336,
      y1: 222,
    });
  });

  it('is null for an empty image size', () => {
    expect(mapBoxToSource(box, { width: 0, height: 0 }, LOCATOR)).toBeNull();
    expect(mapBoxToSource(box, LOCATOR, { width: 0, height: 0 })).toBeNull();
  });
});

describe('planCrop', () => {
  it('plans the crop in source pixels with the upscale that makes text 32 px tall', () => {
    expect(planCrop(STICKER, LOCATOR, { width: 2400, height: 1800 })).toEqual({
      left: 912,
      top: 672,
      width: 432,
      height: 216,
      outputLongEdge: 576,
    });
  });

  it('upscales at most three times, including from a source smaller than the locator image', () => {
    const words = [word(100, 100), word(200, 200), word(340, 390)];
    expect(planCrop(words, SQUARE, { width: 800, height: 800 })).toEqual({
      left: 64,
      top: 64,
      width: 272,
      height: 272,
      outputLongEdge: 816,
    });
  });

  it('is null when there is no usable text region', () => {
    expect(planCrop([], LOCATOR, LOCATOR)).toBeNull();
    expect(planCrop(STICKER, LOCATOR, { width: 0, height: 0 })).toBeNull();
  });

  it('is null when a side of the crop is under 96 source pixels', () => {
    const words = (lastY: number) => [word(400, 300), word(480, 320), word(420, lastY)];
    expect(planCrop(words(346), SQUARE, SQUARE)?.height).toBe(96);
    expect(planCrop(words(345), SQUARE, SQUARE)).toBeNull();
  });

  it('is null when the crop is over 85% of the source', () => {
    const words = (lastY: number) => [word(20, 20), word(920, 400), word(20, lastY)];
    expect(planCrop(words(820), SQUARE, SQUARE)).toMatchObject({ width: 1000, height: 850 });
    expect(planCrop(words(821), SQUARE, SQUARE)).toBeNull();
  });

  it('is null when the crop would not show text 1.25 times larger than the 1400 px full frame', () => {
    // At the 3x upscale limit, a 580 px source reaches only 1.24x and a 590 px one 1.26x.
    const words = [word(100, 100, 50, 5), word(200, 200, 50, 5), word(350, 395, 50, 5)];
    expect(planCrop(words, SQUARE, { width: 580, height: 580 })).toBeNull();
    expect(planCrop(words, SQUARE, { width: 590, height: 590 })).not.toBeNull();
  });

  it('crops a large source even when the text needs no upscale from source pixels', () => {
    // 13 px in the locator is 31 px in a 2400 px source but only 18 px at 1400 px.
    const words = [word(100, 100, 60, 13), word(200, 140, 60, 13), word(300, 180, 60, 13)];
    expect(planCrop(words, SQUARE, { width: 2400, height: 2400 })).not.toBeNull();
  });

  it('caps the output at 2400 px', () => {
    const words = [word(100, 100, 50, 5), word(200, 120, 50, 5), word(510, 140, 50, 5)];
    expect(planCrop(words, SQUARE, { width: 4000, height: 4000 })).toMatchObject({ width: 1920, outputLongEdge: 2400 });
  });
});

describe('hasReadableWord', () => {
  it('needs two letters or digits in one word, at any confidence', () => {
    expect(hasReadableWord([word(0, 0, 60, 10, 'AB', 1)])).toBe(true);
    expect(hasReadableWord([word(0, 0, 60, 10, 'A'), word(0, 0, 60, 10, '-|.')])).toBe(false);
    expect(hasReadableWord([])).toBe(false);
  });
});
