// Sticker scan service. Preprocessing uses REAL sharp on generated images; the
// OCR engine is a FAKE, so Tesseract never runs here.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { OcrPass, OcrPassProfile } from '../../src/services/sticker-extraction.js';
import {
  activeStickerScans,
  IMAGE_TOO_LARGE_MESSAGE,
  IMAGE_UNREADABLE_MESSAGE,
  MAX_CONCURRENT_STICKER_SCANS,
  OCR_BUSY_MESSAGE,
  prepareStickerImage,
  scanSticker,
  STICKER_OCR_DEADLINE_MS,
  type LazyStickerVariant,
  type PreparedStickerImage,
  type StickerOcrEngine,
  type StickerVariant,
} from '../../src/services/sticker-scan.service.js';

let dir: string;
let smallPng: string;
let largeJpeg: string;
let corruptPng: string;
let truncatedJpeg: string;

/**
 * A decompression-bomb-style PNG: the header claims the given size, but the
 * file carries only a few KB of compressed pixel data.
 */
function pngHeaderOnly(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([length, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // greyscale
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.alloc(4096))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'fixit-sticker-test-'));
  smallPng = join(dir, 'small.png');
  largeJpeg = join(dir, 'large.jpg');
  corruptPng = join(dir, 'corrupt.png');
  truncatedJpeg = join(dir, 'truncated.jpg');
  await sharp({ create: { width: 231, height: 169, channels: 3, background: '#ffffff' } }).png().toFile(smallPng);
  await sharp({ create: { width: 2400, height: 1800, channels: 3, background: '#dddddd' } }).jpeg().toFile(largeJpeg);
  // Valid PNG signature followed by garbage: passes the upload signature check, cannot be decoded.
  await writeFile(corruptPng, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 7)]));
  const fullJpeg = await readFile(largeJpeg);
  await writeFile(truncatedJpeg, fullJpeg.subarray(0, Math.floor(fullJpeg.length / 3)));
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('prepareStickerImage', () => {
  it('upscales small photos instead of rejecting them, into four profiled variants', async () => {
    const prepared = await prepareStickerImage(smallPng);
    expect(prepared.originalLongEdge).toBe(231);
    expect(prepared.variants.map((v) => v.binarized)).toEqual([false, true, false, true]);
    const widths = await Promise.all(prepared.variants.map(async (v) => (await sharp(v.png).metadata()).width));
    expect(widths).toEqual([1000, 1000, 1400, 1400]);
  });

  it('flattens transparency so variants are a single opaque grey channel', async () => {
    const transparent = join(dir, 'transparent.png');
    await sharp({ create: { width: 300, height: 200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .png()
      .toFile(transparent);
    const prepared = await prepareStickerImage(transparent);
    for (const variant of prepared.variants) {
      const meta = await sharp(variant.png).metadata();
      expect(meta.channels).toBe(1);
      expect(meta.hasAlpha).toBe(false);
    }
  });

  it('downscales large photos and outputs single-channel greyscale', async () => {
    const prepared = await prepareStickerImage(largeJpeg);
    expect(prepared.originalLongEdge).toBe(2400);
    const meta = await sharp(prepared.variants[0].png).metadata();
    expect(meta.width).toBe(1000);
    expect(meta.channels).toBe(1);
  });

  it('rejects undecodable and truncated content with a client-safe 400', async () => {
    const truncatedPng = join(dir, 'truncated-500.png');
    await writeFile(truncatedPng, pngHeaderOnly(500, 500)); // header fine, pixel data incomplete
    for (const file of [corruptPng, truncatedJpeg, truncatedPng]) {
      await expect(prepareStickerImage(file)).rejects.toMatchObject({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: IMAGE_UNREADABLE_MESSAGE,
      });
    }
  });

  it('rejects oversized dimensions from the header, before decoding any pixels', async () => {
    const cases: Array<[number, number]> = [
      [20_000, 20_000], // 400 MP decompression bomb
      [12_000, 100], // one side too long
      [7_000, 7_000], // 49 MP, sides within limit
    ];
    for (const [width, height] of cases) {
      const file = join(dir, `bomb-${width}x${height}.png`);
      await writeFile(file, pngHeaderOnly(width, height));
      await expect(prepareStickerImage(file)).rejects.toMatchObject({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: IMAGE_TOO_LARGE_MESSAGE,
      });
    }
  });
});

describe('scanSticker with a fake engine', () => {
  const word = (text: string, x0: number, y0: number) => ({ text, confidence: 90, bbox: { x0, y0, x1: x0 + text.length * 10, y1: y0 + 20 } });
  const goodWords = [word('MODEL', 0, 0), word('RT21M6215SG/AA', 70, 0)];
  const profiles: OcrPassProfile[] = [
    { layout: 'sparse', binarized: false },
    { layout: 'auto', binarized: false },
    { layout: 'sparse', binarized: true },
    { layout: 'auto', binarized: true },
  ];
  const agreeing: OcrPass[] = [...profiles, ...profiles].map((profile) => ({ text: 'SAMSUNG', words: goodWords, profile }));

  it('passes every variant and a bounded deadline to the engine, then aggregates', async () => {
    const engine: StickerOcrEngine = { readPasses: vi.fn().mockResolvedValue(agreeing) };
    const before = Date.now();
    const result = await scanSticker(largeJpeg, engine);
    const [image, budget] = vi.mocked(engine.readPasses).mock.calls[0];
    expect(image.variants).toHaveLength(4);
    expect(budget.deadline).toBeGreaterThanOrEqual(before + STICKER_OCR_DEADLINE_MS);
    expect(budget.deadline).toBeLessThanOrEqual(Date.now() + STICKER_OCR_DEADLINE_MS);
    expect(result.modelNumber).toEqual({ value: 'RT21M6215SG/AA', status: 'DETECTED', candidates: ['RT21M6215SG/AA'] });
    expect(result.brand.value).toBe('Samsung');
    expect(result.message).toBeNull();
  });

  it('adds an advisory hint for small photos without changing the fields', async () => {
    const engine: StickerOcrEngine = {
      readPasses: vi.fn().mockResolvedValue(agreeing.map((p, i) => (i < 6 ? p : { ...p, words: [] }))),
    };
    const result = await scanSticker(smallPng, engine);
    expect(result.brand.status).toBe('DETECTED');
    expect(result.modelNumber.status).toBe('DETECTED');
    expect(result.message).toBeNull();

    const fewer: StickerOcrEngine = { readPasses: vi.fn().mockResolvedValue(agreeing.slice(0, 2)) };
    const partial = await scanSticker(smallPng, fewer);
    expect(partial.modelNumber.status).toBe('UNCERTAIN');
    expect(partial.message).toContain('closer');
  });

  it('treats passes cut short by the deadline conservatively', async () => {
    const cutShort: StickerOcrEngine = { readPasses: vi.fn().mockResolvedValue(agreeing.slice(0, 3)) };
    const result = await scanSticker(smallPng, cutShort, { deadlineMs: 50 });
    expect(result.modelNumber.status).toBe('UNCERTAIN');
    expect(result.brand.status).toBe('UNCERTAIN');

    const nothing: StickerOcrEngine = { readPasses: vi.fn().mockResolvedValue([]) };
    expect((await scanSticker(smallPng, nothing, { deadlineMs: 50 })).modelNumber.status).toBe('NOT_FOUND');
  });

  it('propagates engine failures for the controller to map, and releases the slot', async () => {
    const engine: StickerOcrEngine = { readPasses: vi.fn().mockRejectedValue(new Error('engine down')) };
    await expect(scanSticker(smallPng, engine)).rejects.toThrow('engine down');
    expect(activeStickerScans()).toBe(0);
  });

  it(`rejects a scan beyond ${MAX_CONCURRENT_STICKER_SCANS} concurrent ones with 503 OCR_BUSY`, async () => {
    const releases: Array<() => void> = [];
    const slow: StickerOcrEngine = {
      readPasses: () => new Promise<OcrPass[]>((resolve) => releases.push(() => resolve([]))),
    };
    const running = Array.from({ length: MAX_CONCURRENT_STICKER_SCANS }, () => scanSticker(smallPng, slow));
    await vi.waitFor(() => expect(releases).toHaveLength(MAX_CONCURRENT_STICKER_SCANS));

    await expect(scanSticker(smallPng, slow)).rejects.toMatchObject({ statusCode: 503, code: 'OCR_BUSY', message: OCR_BUSY_MESSAGE });

    releases.forEach((release) => release());
    await Promise.all(running);
    expect(activeStickerScans()).toBe(0);
    const engine: StickerOcrEngine = { readPasses: vi.fn().mockResolvedValue([]) };
    await expect(scanSticker(smallPng, engine)).resolves.toBeDefined();
  });
});

describe('high-resolution refinement (real sharp)', () => {
  // A black marker on a white photo, in upright pixels of a 4000 x 3000 (or
  // 3000 x 4000) image. In the 1000 px locator it covers (650,150)-(750,200)
  // landscape and (450,650)-(550,700) portrait.
  const LANDSCAPE = { width: 4000, height: 3000, marker: { left: 2600, top: 600, width: 400, height: 200 } };
  const PORTRAIT = { width: 3000, height: 4000, marker: { left: 1800, top: 2600, width: 400, height: 200 } };
  type Scene = typeof LANDSCAPE;

  const upright = ({ width, height, marker }: Scene) =>
    sharp({ create: { width, height, channels: 3, background: '#ffffff' } }).composite([
      { input: { create: { width: marker.width, height: marker.height, channels: 3, background: '#000000' } }, left: marker.left, top: marker.top },
    ]);

  async function photo(name: string, scene: Scene, exifRotated = false): Promise<string> {
    const file = join(dir, name);
    if (!exifRotated) {
      await upright(scene).jpeg().toFile(file);
      return file;
    }
    // Stored turned 90 degrees anticlockwise; orientation 6 turns it back.
    const png = await upright(scene).png().toBuffer();
    await sharp(png).rotate(270).withMetadata({ orientation: 6 }).jpeg().toFile(file);
    return file;
  }

  /** Locator words of text height 10 spread over the given box. */
  const locatorWords = (x: number, y: number) =>
    [0, 20, 40].map((dy) => ({ text: 'AB12', confidence: 90, bbox: { x0: x, y0: y + dy, x1: x + 100, y1: y + dy + 10 } }));

  /** Centre and size of the black pixels, as fractions of the image. */
  async function darkRegion(png: Buffer) {
    const { data, info } = await sharp(png).threshold(60).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
    let count = 0;
    let sumX = 0;
    let sumY = 0;
    for (let y = 0; y < info.height; y += 1) {
      for (let x = 0; x < info.width; x += 1) {
        if (data[(y * info.width + x) * info.channels] === 0) {
          count += 1;
          sumX += x;
          sumY += y;
        }
      }
    }
    return { x: sumX / count / info.width, y: sumY / count / info.height, share: count / (info.width * info.height) };
  }

  const deadline = () => ({ deadline: Date.now() + 10_000 });

  /** Builds every crop variant, one at a time, in reading order. */
  async function buildAll(crop: LazyStickerVariant[] | null): Promise<StickerVariant[]> {
    const variants: StickerVariant[] = [];
    for (const build of crop!) variants.push((await build())!);
    return variants;
  }

  // A successful crop holds the process-wide crop slot until release().
  const opened: PreparedStickerImage[] = [];
  const prepare = async (file: string) => {
    const prepared = await prepareStickerImage(file);
    opened.push(prepared);
    return prepared;
  };
  afterEach(async () => {
    await Promise.all(opened.splice(0).map((prepared) => prepared.release!()));
  });

  it.each([
    ['landscape 4000x3000', 'landscape.jpg', LANDSCAPE, false, { width: 1000, height: 750 }, { x: 650, y: 150 }],
    ['portrait 3000x4000', 'portrait.jpg', PORTRAIT, false, { width: 750, height: 1000 }, { x: 450, y: 650 }],
    ['portrait stored sideways with EXIF orientation 6', 'exif6.jpg', PORTRAIT, true, { width: 750, height: 1000 }, { x: 450, y: 650 }],
  ])('crops the located region of a %s photo', async (_, name, scene, exifRotated, locatorSize, at) => {
    const file = await photo(name, scene, exifRotated);
    if (exifRotated) expect(await sharp(file).metadata()).toMatchObject({ width: 4000, height: 3000, orientation: 6 });
    const prepared = await prepare(file);
    const [full] = prepared.variants;
    expect({ width: full.width, height: full.height }).toEqual(locatorSize);
    // The marker is where the locator coordinates say it is.
    const inLocator = await darkRegion(full.png);
    expect(inLocator.x * full.width).toBeCloseTo(at.x + 50, -1);
    expect(inLocator.y * full.height).toBeCloseTo(at.y + 25, -1);

    const crops = await buildAll(await prepared.refine!({ words: locatorWords(at.x, at.y), ...locatorSize }, deadline()));
    expect(crops.map((c) => c.binarized)).toEqual([false, true, false, true]);
    // Region (630,130)-(770,220) padded is 336 x 216 px in the 2400 px decode,
    // upscaled by 32 / 24 to a 448 px long edge; the first two are 80% of that.
    expect(crops.map((c) => c.width)).toEqual([358, 358, 448, 448]);
    for (const crop of crops) {
      expect(await sharp(crop.png).metadata()).toMatchObject({ width: crop.width, height: crop.height, channels: 1 });
    }
    // The marker (240 x 120 of the 336 x 216 crop) sits in the middle of it.
    const inCrop = await darkRegion(crops[3].png);
    expect(inCrop.x).toBeCloseTo(0.5, 1);
    expect(inCrop.y).toBeCloseTo(0.5, 1);
    expect(inCrop.share).toBeCloseTo((240 * 120) / (336 * 216), 1);
  });

  it('thresholds only the binarised crop variants', async () => {
    const file = join(dir, 'gradient.jpg');
    const row = Buffer.from(Array.from({ length: 4000 }, (_, x) => Math.floor((x / 4000) * 256)));
    const ramp = Buffer.alloc(4000 * 3000, row); // a left-to-right gradient
    await sharp(ramp, { raw: { width: 4000, height: 3000, channels: 1 } }).jpeg().toFile(file);
    const prepared = await prepare(file);
    const crops = await buildAll(await prepared.refine!({ words: locatorWords(450, 300), width: 1000, height: 750 }, deadline()));
    for (const crop of crops) {
      const levels = new Set(await sharp(crop.png).toColourspace('b-w').raw().toBuffer());
      if (crop.binarized) expect([...levels].every((level) => level === 0 || level === 255)).toBe(true);
      else expect(levels.size).toBeGreaterThan(2);
    }
  });

  it('does not read the photo again when no crop is worthwhile', async () => {
    const file = await photo('close-up.jpg', LANDSCAPE);
    const prepared = await prepareStickerImage(file);
    await rm(file); // any further read would now fail
    const tall = locatorWords(450, 300).map((w) => ({ ...w, bbox: { ...w.bbox, y1: w.bbox.y0 + 30 } }));
    await expect(prepared.refine!({ words: tall, width: 1000, height: 750 }, deadline())).resolves.toBeNull();
    await expect(prepared.refine!({ words: [], width: 1000, height: 750 }, deadline())).resolves.toBeNull();
  });

  it('does not read the photo after its deadline or after release', async () => {
    const file = await photo('released.jpg', LANDSCAPE);
    const prepared = await prepareStickerImage(file);
    const locator = { words: locatorWords(650, 150), width: 1000, height: 750 };
    const expired = { deadline: Date.now() - 1 };
    await expect(prepared.refine!(locator, expired)).resolves.toBeNull();
    await prepared.release!();
    await rm(file);
    await expect(prepared.refine!(locator, deadline())).resolves.toBeNull();
  });

  it.each([
    ['returns', () => Promise.resolve<OcrPass[]>([])],
    ['fails', () => Promise.reject<OcrPass[]>(new Error('engine down'))],
  ])('settles an unfinished refinement before the scan %s, so the upload can be deleted', async (_, finish) => {
    const file = await photo('abandoned.jpg', LANDSCAPE);
    let settled = false;
    let outcome: unknown = 'pending';
    // Like the real engine at its deadline: starts refinement and stops waiting.
    const engine: StickerOcrEngine = {
      readPasses: (image) => {
        void image.refine!({ words: locatorWords(650, 150), width: 1000, height: 750 }, deadline()).then(
          (value) => {
            settled = true;
            outcome = value;
          },
          (error: unknown) => {
            settled = true;
            outcome = error;
          },
        );
        return finish();
      },
    };
    await scanSticker(file, engine).catch(() => undefined);
    expect(settled).toBe(true);
    expect(outcome).toBeNull(); // stopped, and produced nothing late
    await rm(file); // nothing still holds the file
    expect(activeStickerScans()).toBe(0);
    // The crop slot was given up too.
    const next = await prepare(await photo('after-abandoned.jpg', LANDSCAPE));
    await expect(next.refine!({ words: locatorWords(650, 150), width: 1000, height: 750 }, deadline())).resolves.toHaveLength(4);
  });

  describe('lazy crop variants', () => {
    const locator = { words: locatorWords(650, 150), width: 1000, height: 750 };

    it('needs the photo file only until refine resolves', async () => {
      const file = await photo('lazy-file.jpg', LANDSCAPE);
      const prepared = await prepare(file);
      const crop = await prepared.refine!(locator, deadline());
      await rm(file);
      expect(await buildAll(crop)).toHaveLength(4);
    });

    it('builds the same bytes whichever variant is asked for first', async () => {
      const file = await photo('lazy-order.jpg', LANDSCAPE);
      const first = await prepare(file);
      const inOrder = await buildAll(await first.refine!(locator, deadline()));
      await first.release!();
      const second = await prepare(file);
      const crop = (await second.refine!(locator, deadline()))!;
      for (const i of [3, 1, 2, 0]) expect((await crop[i]())!.png.equals(inOrder[i].png)).toBe(true);
    });

    it('builds nothing after the deadline or after release', async () => {
      const prepared = await prepare(await photo('lazy-stopped.jpg', LANDSCAPE));
      const deadlineAt = Date.now() + 10_000;
      const crop = (await prepared.refine!(locator, { deadline: deadlineAt }))!;
      const clock = vi.spyOn(Date, 'now').mockReturnValue(deadlineAt);
      try {
        await expect(crop[0]()).resolves.toBeNull();
      } finally {
        clock.mockRestore();
      }
      await prepared.release!();
      await expect(crop[0]()).resolves.toBeNull();
    });

    it('is waited for by release, which then gives up the crop slot', async () => {
      const file = await photo('lazy-release.jpg', LANDSCAPE);
      const prepared = await prepare(file);
      const crop = (await prepared.refine!(locator, deadline()))!;
      let outcome: unknown = 'pending';
      void crop[0]().then((value) => (outcome = value));
      await prepared.release!();
      expect(outcome).toBeNull();
      const next = await prepare(file);
      await expect(next.refine!(locator, deadline())).resolves.toHaveLength(4);
    });

    it('gives up the crop slot when building a variant fails', async () => {
      const file = await photo('lazy-failure.jpg', LANDSCAPE);
      const failing = await prepare(file);
      const crop = (await failing.refine!(locator, deadline()))!;
      const broken = vi.spyOn(Object.getPrototypeOf(sharp()) as { toBuffer: () => Promise<unknown> }, 'toBuffer');
      broken.mockRejectedValueOnce(new Error('sharp failed'));
      try {
        await expect(crop[0]()).rejects.toThrow('sharp failed');
      } finally {
        broken.mockRestore();
      }
      const next = await prepare(file);
      await expect(next.refine!(locator, deadline())).resolves.toHaveLength(4);
    });
  });

  describe('one crop at a time', () => {
    const locator = { words: locatorWords(650, 150), width: 1000, height: 750 };

    it('refuses a second crop at once, until the first scan releases the slot', async () => {
      const file = await photo('slot.jpg', LANDSCAPE);
      const [first, second] = [await prepare(file), await prepare(file)];
      const [a, b] = await Promise.all([first.refine!(locator, deadline()), second.refine!(locator, deadline())]);
      expect(a).toHaveLength(4);
      expect(b).toBeNull();
      // Releasing the refused scan does not free the holder's slot, which is
      // kept after the crop was produced because its variants are being read.
      await second.release!();
      const third = await prepare(file);
      await expect(third.refine!(locator, deadline())).resolves.toBeNull();

      await first.release!();
      await expect(third.refine!(locator, deadline())).resolves.toHaveLength(4);
    });

    it('never reads the photo of a refused crop, before or after its cleanup', async () => {
      const holder = await prepare(await photo('holder.jpg', LANDSCAPE));
      await holder.refine!(locator, deadline());
      const file = await photo('refused.jpg', LANDSCAPE);
      const refused = await prepare(file);
      await rm(file); // any read would now reject
      await expect(refused.refine!(locator, deadline())).resolves.toBeNull();
      await refused.release!();
      await holder.release!();
      await expect(refused.refine!(locator, deadline())).resolves.toBeNull();
    });

    it('frees the slot when the crop fails', async () => {
      const file = await photo('vanishing.jpg', LANDSCAPE);
      const failing = await prepare(file);
      await rm(file);
      await expect(failing.refine!(locator, deadline())).rejects.toThrow();
      const next = await prepare(await photo('after-failure.jpg', LANDSCAPE));
      await expect(next.refine!(locator, deadline())).resolves.toHaveLength(4);
    });

    it('frees the slot when the deadline passes during the crop', async () => {
      const file = await photo('slow.jpg', LANDSCAPE);
      const [slow, next] = [await prepare(file), await prepare(file)];
      // Long enough to start the crop, far too short to decode 4000 x 3000.
      await expect(slow.refine!(locator, { deadline: Date.now() + 5 })).resolves.toBeNull();
      await expect(next.refine!(locator, deadline())).resolves.toHaveLength(4);
    });

    it('is not taken by a photo that needs no crop', async () => {
      const file = await photo('no-crop.jpg', LANDSCAPE);
      const [closeUp, distant] = [await prepare(file), await prepare(file)];
      await expect(closeUp.refine!({ ...locator, words: [] }, deadline())).resolves.toBeNull();
      await expect(distant.refine!(locator, deadline())).resolves.toHaveLength(4);
    });
  });

  const fixtures = fileURLToPath(new URL('../ocr-real/fixtures/', import.meta.url));
  const baselineFile = join(fixtures, 'baseline-85fac41.json'); // local only (git-ignored)

  it.skipIf(!existsSync(baselineFile))('produces full-frame variants byte-identical to the baseline', async () => {
    const baseline = JSON.parse(await readFile(baselineFile, 'utf8')) as {
      fixtures: Array<{ file: string; variants: Array<{ binarized: boolean; width: number; height: number; sha256: string }> }>;
    };
    expect(baseline.fixtures.length).toBeGreaterThan(0);
    for (const fixture of baseline.fixtures) {
      const { variants } = await prepareStickerImage(join(fixtures, fixture.file));
      expect(
        variants.map(({ png, binarized, width, height }) => ({
          binarized,
          width,
          height,
          sha256: createHash('sha256').update(png).digest('hex'),
        })),
      ).toEqual(fixture.variants);
    }
  });
});
