// POST /ocr/sticker HTTP behaviour. The sticker service is MOCKED here: these
// tests cover auth, validation, envelopes, rate limiting and temp-file cleanup,
// not OCR quality (see tests/ocr-real for real Tesseract runs).
import { existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { resetRateLimits } from '../../src/middleware/rateLimit.js';
import * as applianceScan from '../../src/services/appliance-scan.service.js';
import * as stickerScan from '../../src/services/sticker-scan.service.js';
import { signAccessToken } from '../../src/services/token.service.js';
import { HttpError } from '../../src/utils/httpError.js';

vi.mock('../../src/services/sticker-scan.service.js', () => ({ scanSticker: vi.fn() }));
vi.mock('../../src/services/appliance-scan.service.js', () => ({ recognizeErrorCode: vi.fn() }));

const authHeader = `Bearer ${signAccessToken('00000000-0000-7000-8000-000000000001')}`;
const scanStickerMock = vi.mocked(stickerScan.scanSticker);
const recognizeErrorCodeMock = vi.mocked(applianceScan.recognizeErrorCode);

const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const png = Buffer.concat([pngSignature, Buffer.alloc(48, 1)]);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

const uncertainResult = {
  brand: { value: 'Samsung', status: 'DETECTED' as const, candidates: ['Samsung'] },
  modelNumber: { value: null, status: 'UNCERTAIN' as const, candidates: ['RT21M6215SG/AA', 'RT21M62155G/AA'] },
  message: 'Some details were hard to read.',
};

function upload(buffer: Buffer, filename = 'sticker.png', contentType = 'image/png') {
  return request(app).post('/ocr/sticker').set('Authorization', authHeader).attach('image', buffer, { filename, contentType });
}

function ocrTempFileNames(): string[] {
  return readdirSync(tmpdir()).filter((name) => name.startsWith('fixit-ocr-'));
}

beforeEach(() => {
  resetRateLimits();
  vi.resetAllMocks();
  scanStickerMock.mockResolvedValue(uncertainResult);
});

afterEach(() => {
  resetRateLimits();
});

describe('POST /ocr/sticker', () => {
  it('requires authentication before parsing the upload', async () => {
    const response = await request(app).post('/ocr/sticker').attach('image', png, { filename: 'a.png', contentType: 'image/png' });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(scanStickerMock).not.toHaveBeenCalled();
  });

  it('returns per-field results unchanged and deletes the temporary upload', async () => {
    const response = await upload(png);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true, data: uncertainResult });
    const tempPath = scanStickerMock.mock.calls[0][0];
    expect(tempPath).toMatch(/fixit-ocr-[0-9a-f-]+\.png$/);
    await vi.waitFor(() => expect(existsSync(tempPath)).toBe(false));
  });

  it('accepts JPEG uploads', async () => {
    expect((await upload(jpeg, 'sticker.jpg', 'image/jpeg')).status).toBe(200);
  });

  it('rejects unsupported types and mismatched content before OCR', async () => {
    const before = new Set(ocrTempFileNames());
    const text = await upload(Buffer.from('not an image'), 'notes.txt', 'text/plain');
    const mismatch = await upload(jpeg, 'mislabeled.png', 'image/png');

    expect(text.status).toBe(400);
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.error.message).toBe('image: File content does not match a JPEG, PNG and WebP image');
    expect(scanStickerMock).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(ocrTempFileNames().filter((name) => !before.has(name))).toEqual([]));
  });

  it('rejects files larger than 5 MB', async () => {
    const response = await upload(Buffer.concat([pngSignature, Buffer.alloc(5 * 1024 * 1024)]));
    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe('image: File too large. Maximum size is 5 MB');
    expect(scanStickerMock).not.toHaveBeenCalled();
  });

  it('maps undecodable image content to a validation error and cleans up', async () => {
    scanStickerMock.mockRejectedValueOnce(new HttpError(400, 'VALIDATION_ERROR', 'image: The file could not be read as an image'));
    const response = await upload(png);
    expect(response.status).toBe(400);
    expect(response.body.error).toEqual({ code: 'VALIDATION_ERROR', message: 'image: The file could not be read as an image' });
    await vi.waitFor(() => expect(existsSync(scanStickerMock.mock.calls[0][0])).toBe(false));
  });

  it('returns a generic error without engine details when OCR fails, and cleans up', async () => {
    scanStickerMock.mockRejectedValueOnce(new Error('tesseract worker crashed: /secret/path'));
    const response = await upload(png);
    expect(response.status).toBe(500);
    expect(response.body).toEqual({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } });
    await vi.waitFor(() => expect(existsSync(scanStickerMock.mock.calls[0][0])).toBe(false));
  });

  it('maps OCR_BUSY to a client-safe 503 and cleans up', async () => {
    scanStickerMock.mockRejectedValueOnce(new HttpError(503, 'OCR_BUSY', 'Sticker scanning is busy right now.'));
    const response = await upload(png);
    expect(response.status).toBe(503);
    expect(response.body.error).toEqual({ code: 'OCR_BUSY', message: 'Sticker scanning is busy right now.' });
    await vi.waitFor(() => expect(existsSync(scanStickerMock.mock.calls[0][0])).toBe(false));
  });

  it('returns 503 without accepting the upload when sticker OCR is disabled', async () => {
    const mutableEnv = env as { OCR_STICKER_ENABLED: boolean };
    mutableEnv.OCR_STICKER_ENABLED = false;
    let response;
    try {
      response = await upload(png);
    } finally {
      mutableEnv.OCR_STICKER_ENABLED = true;
    }
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('OCR_STICKER_DISABLED');
    expect(scanStickerMock).not.toHaveBeenCalled();
  });

  it('rate limits per user in its own bucket, leaving error-code scans available', async () => {
    for (let i = 0; i < env.RATE_LIMIT_AUTH_MAX; i += 1) {
      expect((await upload(png)).status).toBe(200);
    }
    const limited = await upload(png);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');

    recognizeErrorCodeMock.mockResolvedValue({ status: 'UNREADABLE', code: null, candidates: [], message: 'x', ocrConfidence: 0 });
    const errorCode = await request(app)
      .post('/ocr/error-code')
      .set('Authorization', authHeader)
      .attach('image', png, { filename: 'display.png', contentType: 'image/png' });
    expect(errorCode.status).toBe(200);
  });
});
