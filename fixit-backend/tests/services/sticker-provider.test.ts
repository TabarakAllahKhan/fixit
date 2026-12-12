// Provider choice in scanSticker: real Vision reader with fetch stubbed, fake
// Tesseract engine. No request leaves the process.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import type { OcrPass } from '../../src/services/sticker-extraction.js';
import {
  activeStickerScans,
  IMAGE_TOO_LARGE_MESSAGE,
  IMAGE_UNREADABLE_MESSAGE,
  MAX_CONCURRENT_STICKER_SCANS,
  scanSticker,
  type StickerOcrEngine,
} from '../../src/services/sticker-scan.service.js';
import { resetVisionLimits } from '../../src/services/sticker-vision.service.js';
import { completion, extraction, jsonResponse } from '../fixtures/visionResponses.js';

const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal('fetch', fetchMock);

const pass: OcrPass = { text: 'LG ELECTRONICS', words: [], profile: { layout: 'sparse', binarized: false } };
const readPasses = vi.fn<StickerOcrEngine['readPasses']>();
const engine: StickerOcrEngine = { readPasses };

let dir: string;
let photo: string;
let log: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'fixit-provider-test-'));
  photo = join(dir, 'private-name.jpg');
  await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#dddddd' } }).jpeg().toFile(photo);
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true, force: true });
});
beforeEach(() => {
  env.OCR_STICKER_PROVIDER = 'groq';
  resetVisionLimits();
  fetchMock.mockReset().mockImplementation(async () => completion(extraction()));
  readPasses.mockReset().mockResolvedValue([pass]);
  log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => {
  env.OCR_STICKER_PROVIDER = 'tesseract';
  log.mockRestore();
  expect(activeStickerScans()).toBe(0);
});

const line = () => {
  const lines = log.mock.calls.filter(([tag]: unknown[]) => tag === '[ocr-sticker:provider]');
  expect(lines).toHaveLength(1);
  return JSON.parse(lines[0][1] as string);
};
const localResult = async () => {
  env.OCR_STICKER_PROVIDER = 'tesseract';
  const result = await scanSticker(photo, engine);
  env.OCR_STICKER_PROVIDER = 'groq';
  readPasses.mockClear();
  log.mockClear();
  return result;
};

it('never calls Vision in Tesseract-only mode', async () => {
  env.OCR_STICKER_PROVIDER = 'tesseract';
  await scanSticker(photo, engine);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(readPasses).toHaveBeenCalledTimes(1);
  expect(line()).toMatchObject({ provider: 'tesseract', fallback: false, reason: null, visionMs: null });
});

it('returns a Vision reading without running Tesseract', async () => {
  const result = await scanSticker(photo, engine);
  expect(result.brand).toMatchObject({ value: 'Samsung', status: 'DETECTED' });
  expect(readPasses).not.toHaveBeenCalled();
  expect(line()).toMatchObject({
    provider: 'groq',
    fallback: false,
    reason: null,
    tesseractMs: null,
    inputTokens: 2500,
    outputTokens: 100,
    brandStatus: 'DETECTED',
    modelStatus: 'UNCERTAIN',
    visionRequestsToday: 1,
  });
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/Samsung|RT21M|private-name|base64|test-dummy/i);
});

it('keeps a Vision reading that found nothing', async () => {
  fetchMock.mockImplementation(async () => completion(extraction({ brand: null, modelNumber: null })));
  const result = await scanSticker(photo, engine);
  expect([result.brand.status, result.modelNumber.status]).toEqual(['NOT_FOUND', 'NOT_FOUND']);
  expect(readPasses).not.toHaveBeenCalled();
});

describe('fallback', () => {
  it.each([
    ['a provider error', () => jsonResponse(500, {}), 'SERVER'],
    ['a rate limit', () => jsonResponse(429, {}), 'RATE_LIMIT'],
    ['unusable output', () => completion('not json'), 'MALFORMED_JSON'],
  ])('returns the Tesseract result unchanged after %s', async (_, response, reason) => {
    const local = await localResult();
    fetchMock.mockImplementation(async () => response());
    expect(await scanSticker(photo, engine)).toEqual(local);
    expect(readPasses).toHaveBeenCalledTimes(1);
    expect(line()).toMatchObject({ provider: 'tesseract', fallback: true, reason, tesseractMs: expect.any(Number) });
  });

  it('releases the slot when Tesseract then fails too', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    readPasses.mockRejectedValue(new Error('engine down'));
    await expect(scanSticker(photo, engine)).rejects.toThrow('engine down');
    expect(line()).toMatchObject({ provider: 'tesseract', reason: 'PROVIDER_ERROR', brandStatus: null });
  });

  it('takes the Tesseract path, and its 400, when the image cannot be decoded', async () => {
    const truncated = join(dir, 'truncated.jpg');
    const whole = await readFile(photo);
    await writeFile(truncated, whole.subarray(0, Math.floor(whole.length / 3)));
    await expect(scanSticker(truncated, engine)).rejects.toMatchObject({ statusCode: 400, message: IMAGE_UNREADABLE_MESSAGE });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(line()).toMatchObject({ reason: 'IMAGE_PREPARATION' });
  });
});

it('checks the header and size before anything is sent', async () => {
  const unreadable = join(dir, 'unreadable.png');
  await writeFile(unreadable, 'not an image');
  await expect(scanSticker(unreadable, engine)).rejects.toMatchObject({ statusCode: 400, message: IMAGE_UNREADABLE_MESSAGE });

  const wide = join(dir, 'wide.png');
  await sharp({ create: { width: 10_001, height: 4, channels: 3, background: '#ffffff' } }).png().toFile(wide);
  await expect(scanSticker(wide, engine)).rejects.toMatchObject({ statusCode: 400, message: IMAGE_TOO_LARGE_MESSAGE });

  expect(fetchMock).not.toHaveBeenCalled();
  expect(readPasses).not.toHaveBeenCalled();
});

it('keeps the concurrency limit while Vision is waiting', async () => {
  let answer!: () => void;
  const gate = new Promise<void>((resolve) => (answer = resolve));
  fetchMock.mockImplementation(async () => {
    await gate;
    return completion(extraction());
  });
  const running = Array.from({ length: MAX_CONCURRENT_STICKER_SCANS }, () => scanSticker(photo, engine));
  await expect(scanSticker(photo, engine)).rejects.toMatchObject({ statusCode: 503, code: 'OCR_BUSY' });
  answer();
  await Promise.all(running);
});
