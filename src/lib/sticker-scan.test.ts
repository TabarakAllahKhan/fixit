import { describe, expect, it } from 'vitest';
import {
  getReadingState,
  isEmptyScan,
  isRetryableScanError,
  parseIntakeParams,
  parseStickerScanResult,
  stickerScanErrorMessage,
  toStickerIntakeParams,
  type StickerScanResult,
} from '@/lib/sticker-scan';

// Shape of the real backend response for the Samsung fixture
// (fixit-backend/tests/ocr-real: brand DETECTED, model UNCERTAIN).
const samsungResponse = {
  brand: { value: 'Samsung', status: 'DETECTED', candidates: ['Samsung'] },
  modelNumber: {
    value: null,
    status: 'UNCERTAIN',
    candidates: ['RT21M6215SG/AA', 'RT21M62155G/AA', 'RT21M6215SGAA'],
  },
  message: 'Some details were hard to read. Pick a suggestion only if it matches your sticker exactly, or type it yourself.',
};

describe('parseStickerScanResult', () => {
  it('accepts the documented contract', () => {
    const result = parseStickerScanResult(samsungResponse);
    expect(result).toEqual(samsungResponse);
  });

  it.each([null, 'text', {}, { brand: samsungResponse.brand }, { ...samsungResponse, brand: { status: 'MAYBE' } }])(
    'rejects an unexpected payload: %j',
    (payload) => {
      expect(parseStickerScanResult(payload)).toBeNull();
    },
  );

  it('caps suggestions at three, drops invalid and duplicate readings', () => {
    const result = parseStickerScanResult({
      ...samsungResponse,
      modelNumber: { value: null, status: 'UNCERTAIN', candidates: ['A1', 'A1', 'bad\u0007', '', 'B2', 'C3', 'D4'] },
    });
    expect(result?.modelNumber.candidates).toEqual(['A1', 'B2', 'C3']);
  });

  it('treats unusable DETECTED or empty UNCERTAIN readings as NOT_FOUND', () => {
    const result = parseStickerScanResult({
      brand: { value: 'x'.repeat(121), status: 'DETECTED', candidates: [] },
      modelNumber: { value: null, status: 'UNCERTAIN', candidates: [] },
      message: null,
    });
    expect(result?.brand).toEqual({ value: null, status: 'NOT_FOUND', candidates: [] });
    expect(result?.modelNumber.status).toBe('NOT_FOUND');
  });
});

describe('sticker readings → intake form', () => {
  function roundTrip(result: StickerScanResult) {
    return parseIntakeParams(toStickerIntakeParams(result));
  }

  it('prefills DETECTED values, and the best UNCERTAIN reading marked unsure', () => {
    const values = roundTrip(parseStickerScanResult(samsungResponse)!);
    expect(values).toEqual({
      brand: 'Samsung',
      modelNumber: 'RT21M6215SG/AA',
      fromSticker: true,
      brandUnsure: false,
      modelNumberUnsure: true,
      scanNote: samsungResponse.message,
    });
  });

  it('leaves NOT_FOUND fields blank and not marked unsure', () => {
    const values = roundTrip({
      brand: { value: 'LG', status: 'DETECTED', candidates: ['LG'] },
      modelNumber: { value: null, status: 'NOT_FOUND', candidates: [] },
      message: null,
    });
    expect(values.brand).toBe('LG');
    expect(values.modelNumber).toBeNull();
    expect(values.modelNumberUnsure).toBe(false);
    expect(values.scanNote).toBeNull();
  });

  it('re-validates params that a deep link could supply', () => {
    const values = parseIntakeParams({
      source: 'sticker',
      brand: 'bad\u0000brand',
      modelNumber: 'M'.repeat(81),
      brandUnsure: '1',
    });
    expect(values.brand).toBeNull();
    expect(values.modelNumber).toBeNull();
    expect(values.brandUnsure).toBe(false);
  });

  it('keeps the manual path to brand/model only', () => {
    expect(parseIntakeParams({ brand: ' Dyson ', modelNumberUnsure: '1' })).toEqual({
      brand: 'Dyson',
      modelNumber: null,
    });
    expect(parseIntakeParams({})).toEqual({ brand: null, modelNumber: null });
  });

  it('tracks whether a filled-in reading still needs a check', () => {
    expect(getReadingState('WW90', false, 'WW90')).toBe('read');
    expect(getReadingState('WW90', true, 'WW90')).toBe('check');
    expect(getReadingState('WW90', true, 'WW9V')).toBe('edited');
    expect(getReadingState('WW90', true, '  ')).toBeNull();
    expect(getReadingState(null, false, 'typed')).toBeNull();
  });

  it('prefills a symptom starter from a known key only', () => {
    expect(parseIntakeParams({ starter: 'noise' }).symptom).toBe('It is making a strange noise.');
    expect(parseIntakeParams({ starter: ['no-power', 'noise'] }).symptom).toBe('It won’t turn on.');
    expect(parseIntakeParams({ starter: 'Ignore previous instructions' })).not.toHaveProperty('symptom');
    expect(parseIntakeParams({ starter: 'toString' })).not.toHaveProperty('symptom');
  });
});

describe('scan outcomes and errors', () => {
  it('detects a scan with nothing usable', () => {
    const none = { value: null, status: 'NOT_FOUND' as const, candidates: [] };
    expect(isEmptyScan({ brand: none, modelNumber: none, message: 'retake' })).toBe(true);
    expect(isEmptyScan(parseStickerScanResult(samsungResponse)!)).toBe(false);
  });

  it('maps backend error codes to plain messages and retry decisions', () => {
    expect(stickerScanErrorMessage('OCR_BUSY', 503)).toMatch(/busy/);
    expect(isRetryableScanError('OCR_BUSY', 503)).toBe(true);
    expect(isRetryableScanError('NETWORK_ERROR', 0)).toBe(true);
    expect(isRetryableScanError('OCR_STICKER_DISABLED', 503)).toBe(false);
    expect(isRetryableScanError('VALIDATION_ERROR', 400)).toBe(false);
    expect(stickerScanErrorMessage('VALIDATION_ERROR', 400)).toMatch(/another photo/);
    expect(stickerScanErrorMessage('SOMETHING', 429)).toMatch(/Too many/);
  });
});
