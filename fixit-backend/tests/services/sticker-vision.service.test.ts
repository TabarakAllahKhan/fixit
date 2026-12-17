// Vision reader: the real Groq SDK and real sharp, with fetch stubbed. No request
// leaves the process.
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { RETAKE_MESSAGE, UNCERTAIN_MESSAGE } from '../../src/services/sticker-extraction.js';
import { RESPONSE_JSON_SCHEMA, toStickerScanData, validateModel, type Extraction } from '../../src/services/sticker-vision.js';
import { readStickerWithVision, resetVisionLimits, VISION_COOLDOWN_MS } from '../../src/services/sticker-vision.service.js';
import { completion, extraction, jsonResponse } from '../fixtures/visionResponses.js';

const fetchMock = vi.fn<typeof fetch>();
// Before the first call: the SDK client keeps the fetch it was built with.
vi.stubGlobal('fetch', fetchMock);

const defaults = { ...env };
let dir: string;
let photo: string;
let consoleSpies: ReturnType<typeof vi.spyOn>[];

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'fixit-vision-test-'));
  photo = join(dir, 'sticker.jpg');
  await sharp({ create: { width: 3000, height: 1500, channels: 3, background: '#dddddd' } })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toFile(photo);
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true, force: true });
});
beforeEach(() => {
  resetVisionLimits();
  fetchMock.mockReset().mockImplementation(async () => completion(extraction()));
  consoleSpies = (['log', 'warn', 'error'] as const).map((method) => vi.spyOn(console, method).mockImplementation(() => undefined));
});
afterEach(() => {
  Object.assign(env, defaults);
  vi.useRealTimers();
  consoleSpies.forEach((spy) => spy.mockRestore());
});

const scan = (file = photo) => readStickerWithVision(file, { lowResolution: false });
const sentBody = (call = 0) => JSON.parse(String(fetchMock.mock.calls[call][1]?.body));
const logged = () => JSON.stringify(consoleSpies.flatMap((spy) => spy.mock.calls));

describe('request', () => {
  it('sends one strict, non-streaming request with the configured model', async () => {
    const outcome = await scan();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/openai/v1/chat/completions');
    expect(sentBody()).toMatchObject({
      model: 'qwen/qwen3.8-27b',
      temperature: 0,
      stream: false,
      reasoning_effort: 'none',
      response_format: { type: 'json_schema', json_schema: { strict: true, schema: RESPONSE_JSON_SCHEMA } },
    });
    expect(sentBody().tools).toBeUndefined();
    expect(outcome).toMatchObject({ failure: null, usage: { inputTokens: 2500, outputTokens: 100 }, dailyCount: 1 });
  });

  it('sends an upright JPEG data URL, at most 2400 px, without metadata', async () => {
    await scan();
    const url: string = sentBody().messages[0].content[1].image_url.url;
    expect(url.startsWith('data:image/jpeg;base64,')).toBe(true);
    const meta = await sharp(Buffer.from(url.split(',')[1], 'base64')).metadata();
    // 3000x1500 stored sideways (orientation 6).
    expect(meta).toMatchObject({ format: 'jpeg', width: 1200, height: 2400 });
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });
});

describe('failures', () => {
  const failsWith = async (failure: string) => {
    const outcome = await scan();
    expect(outcome).toMatchObject({ result: null, failure });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  };

  it.each([
    [400, 'REJECTED'],
    [401, 'AUTH'],
    [403, 'AUTH'],
    [429, 'RATE_LIMIT'],
    [500, 'SERVER'],
    [503, 'SERVER'],
    [404, 'PROVIDER_ERROR'],
  ])('HTTP %i is %s, tried once', async (status, failure) => {
    fetchMock.mockImplementation(async () => jsonResponse(status, { error: { message: 'nope' } }));
    await failsWith(failure);
  });

  it('a network error is PROVIDER_ERROR', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await failsWith('PROVIDER_ERROR');
  });

  it('a request that outlasts the configured timeout is TIMEOUT', async () => {
    env.OCR_VISION_TIMEOUT_MS = 50;
    fetchMock.mockImplementation(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
    await failsWith('TIMEOUT');
  });

  it.each([
    ['not json', 'stop', 'MALFORMED_JSON'],
    [JSON.stringify({ ...extraction(), serialNumber: 'X' }), 'stop', 'INVALID_SCHEMA'],
    [JSON.stringify(extraction({ modelAlternatives: ['a', 'b', 'c', 'd'] })), 'stop', 'INVALID_SCHEMA'],
    ['', 'stop', 'UNEXPECTED_OUTPUT'],
    [JSON.stringify(extraction()), 'length', 'UNEXPECTED_OUTPUT'],
  ])('unusable output %# is refused', async (content, finishReason, failure) => {
    fetchMock.mockImplementation(async () => completion(content, finishReason));
    await failsWith(failure);
  });

  it('a response without choices is refused', async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, {}));
    // Rejected by the shared Groq client before the reader sees it.
    await failsWith('PROVIDER_ERROR');
  });

  it('logs nothing from a provider error body', async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse(400, { error: { message: 'SECRETTEXT', code: 'json_validate_failed', failed_generation: 'SECRETSERIAL' } }),
    );
    await failsWith('REJECTED');
    expect(logged()).not.toMatch(/SECRET/);
  });

  it('an undecodable image is IMAGE_PREPARATION and sends nothing', async () => {
    const corrupt = join(dir, 'corrupt.jpg');
    await writeFile(corrupt, Buffer.from([0xff, 0xd8, 0xff, 0, 0, 0]));
    expect(await scan(corrupt)).toMatchObject({ result: null, failure: 'IMAGE_PREPARATION', latencyMs: null, dailyCount: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a missing API key sends nothing', async () => {
    env.GROQ_API_KEY = undefined;
    expect(await scan()).toMatchObject({ result: null, failure: 'NOT_CONFIGURED', dailyCount: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('limits', () => {
  it('stops at the daily limit, failed requests included, and resets the next UTC day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T23:59:00Z'));
    env.OCR_VISION_DAILY_LIMIT = 2;
    fetchMock.mockImplementationOnce(async () => jsonResponse(500, {}));
    await scan();
    await scan();
    expect(await scan()).toMatchObject({ failure: 'DAILY_LIMIT', dailyCount: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.setSystemTime(new Date('2026-12-13T00:00:01Z'));
    expect(await scan()).toMatchObject({ failure: null, dailyCount: 1 });
  });

  it('does not exceed the limit when scans overlap', async () => {
    env.OCR_VISION_DAILY_LIMIT = 1;
    const outcomes = await Promise.all([scan(), scan()]);
    expect(outcomes.map((o) => o.failure).sort()).toEqual(['DAILY_LIMIT', null]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends nothing for a while after a 429', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    fetchMock.mockImplementationOnce(async () => jsonResponse(429, {}));
    expect((await scan()).failure).toBe('RATE_LIMIT');
    vi.advanceTimersByTime(VISION_COOLDOWN_MS - 1);
    expect((await scan()).failure).toBe('COOLDOWN');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect((await scan()).failure).toBeNull();
  });
});

describe('reading', () => {
  const read = (overrides: Partial<Extraction> = {}) => toStickerScanData(extraction(overrides), { lowResolution: false });
  const nothing = { value: null, status: 'NOT_FOUND', candidates: [] };
  const suggested = (...candidates: string[]) => ({ value: null, status: 'UNCERTAIN', candidates });

  it('detects a known brand under its reviewed name and only suggests the model', () => {
    expect(read()).toEqual({
      brand: { value: 'Samsung', status: 'DETECTED', candidates: ['Samsung'] },
      modelNumber: suggested('RT21M6215SG/AA'),
      message: UNCERTAIN_MESSAGE,
    });
  });

  it('only suggests an unknown or partly legible brand', () => {
    expect(read({ brand: 'Kenwood', brandEvidence: 'KENWOOD' }).brand).toEqual(suggested('Kenwood'));
    expect(read({ brandLegibility: 'partial' }).brand).toEqual(suggested('Samsung'));
  });

  it('reports an empty reading as not found', () => {
    expect(read({ brand: null, modelNumber: null })).toEqual({ brand: nothing, modelNumber: nothing, message: RETAKE_MESSAGE });
  });

  it.each([
    ['a brand that is not in the visible text', { brand: 'LG' }, 'brand'],
    ['a model that is not in the visible text', { modelEvidence: 'MODEL RT99X' }, 'modelNumber'],
    ['a serial number', { modelNumber: 'BEG24DBJ5', modelEvidence: 'S/N : BEG24DBJ5' }, 'modelNumber'],
    ['a part number', { modelNumber: 'DB68-04023A', modelEvidence: 'P/N DB68-04023A' }, 'modelNumber'],
    ['a specification', { modelNumber: '220-240V', modelEvidence: 'Model 220-240V' }, 'modelNumber'],
    ['an IP rating', { modelNumber: 'IPX4', modelEvidence: 'Model IPX4' }, 'modelNumber'],
  ] as const)('rejects %s', (_, overrides, field) => {
    expect(read({ ...overrides, modelAlternatives: ['ZZ-1234'] })[field]).toEqual(nothing);
  });

  it('offers at most three candidates and drops unusable alternatives', () => {
    expect(read({ modelAlternatives: ['220-240V', 'rt21m62155g/aa', 'RT21M6215SG/AA'] }).modelNumber).toEqual(
      suggested('RT21M6215SG/AA', 'RT21M62155G/AA'),
    );
    expect(read({ modelAlternatives: ['AB-1001', 'AB-1002', 'AB-1003'] }).modelNumber).toEqual(
      suggested('RT21M6215SG/AA', 'AB-1001', 'AB-1002'),
    );
  });

  it('adds the small-photo hint', () => {
    expect(toStickerScanData(extraction(), { lowResolution: true }).message).toContain('closer');
  });
});

// The label of a real phone photo (Midea split AC) that Vision once misread.
// The responses are stubbed: this checks what we do with a reading, not how
// accurately the model reads the photo.
describe('Midea split AC label', () => {
  const MODEL = 'MSAGC-18HRFN1-QC4G';
  const midea = (modelNumber: string) =>
    toStickerScanData(
      extraction({ brand: 'Midea', brandEvidence: 'Midea', modelNumber, modelEvidence: `MODEL ${modelNumber}` }),
      { lowResolution: false },
    );

  it.each([MODEL, 'MSAG-18PRFN-QACAG'])('offers the reading %s unaltered and only as a suggestion', (reading) => {
    const result = midea(reading);
    expect(result.brand).toEqual({ value: 'Midea', status: 'DETECTED', candidates: ['Midea'] });
    expect(result.modelNumber).toEqual({ value: null, status: 'UNCERTAIN', candidates: [reading] });
  });

  // The photo is git-ignored, so this is skipped where it is absent.
  const cameraPhoto = fileURLToPath(new URL('../ocr-real/fixtures/camera/midea-msagc-camera.jpg', import.meta.url));
  it.skipIf(!existsSync(cameraPhoto))('sends the camera photo at the 2400 px cap', async () => {
    await scan(cameraPhoto);
    const url: string = sentBody().messages[0].content[1].image_url.url;
    const meta = await sharp(Buffer.from(url.split(',')[1], 'base64')).metadata();
    expect(meta).toMatchObject({ format: 'jpeg', width: 1800, height: 2400 });
    expect(meta.exif).toBeUndefined();
  });
});

describe('provider rejection log', () => {
  const reject = (status: number, error: Record<string, unknown>) =>
    fetchMock.mockImplementation(async () => jsonResponse(status, { error }));

  it.each([400, 422])('records only the status and code of an HTTP %i', async (status) => {
    reject(status, {
      message: 'SECRET-MESSAGE LRYXC2606S',
      type: 'invalid_request_error',
      code: 'json_validate_failed',
      failed_generation: 'SECRET-GENERATION',
    });
    const outcome = await scan();
    expect(outcome).toMatchObject({ result: null, failure: 'REJECTED' });
    const lines = consoleSpies.flatMap((spy) => spy.mock.calls).map((call) => JSON.parse(String(call[0])));
    expect(lines).toEqual([
      {
        timestamp: expect.any(String),
        level: 'error',
        event: 'groq.provider_status',
        status,
        providerErrorCode: 'json_validate_failed',
      },
    ]);
  });

  it('drops a code that is not a plain identifier', async () => {
    reject(400, { code: 'model LRYXC2606S rejected' });
    await scan();
    expect(logged()).toContain('groq.provider_status');
    expect(logged()).not.toContain('LRYXC');
  });
});

describe('labels and spaced suffixes', () => {
  const read = (modelNumber: string, label = 'MODEL') =>
    extraction({ modelNumber, modelEvidence: `${label} : ${modelNumber}`, modelLegibility: 'clear', modelAlternatives: [] });
  const model = (value: Extraction) => toStickerScanData(value, { lowResolution: false }).modelNumber;

  it.each(['LRYXC2606S /02', 'LRYXC2606S/02', 'LRYXC2606S', 'RT21M6215SG/AA', 'MONO 30 SL-I'])(
    'suggests %s as printed, never as detected',
    (value) => {
      expect(model(read(value))).toEqual({ value: null, status: 'UNCERTAIN', candidates: [value] });
    },
  );

  it.each(['MODEL/MODÈLE', 'MODEL / MODELE'])('accepts the label %s', (label) => {
    expect(validateModel(read('LRYXC2606S /02', label)).status).toBe('CONFIRMED');
  });

  it.each(['220V /50', 'R410A /13', 'IP24 /02', 'AB1234 /HZ', 'AB1234 /VAC', 'LRYXC2606S /2025', 'LRYXC2606S / 02', '504KRWZ3R809 /02 A'])(
    'still rejects %s',
    (value) => {
      expect(model(read(value)).status).toBe('NOT_FOUND');
    },
  );
});
