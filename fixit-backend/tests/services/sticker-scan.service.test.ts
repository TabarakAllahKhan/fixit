// Sticker scan service. Preprocessing uses REAL sharp on generated images; the
// OCR engine is a FAKE, so Tesseract never runs here.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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
  type StickerOcrEngine,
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
