// Pure logic for model-sticker OCR results (POST /ocr/sticker) and for handing
// the reviewed readings to the shared diagnosis intake form. No react-native
// imports, so it runs under Vitest in plain Node.
//
// Mirrors fixit-backend/src/types/ocr.dto.ts. Readings are advisory:
// - DETECTED: prefilled, but the user can still edit it.
// - UNCERTAIN: offered only as tappable suggestions, never prefilled.
// - NOT_FOUND: the field stays blank for the user to fill in.

import { DIAGNOSIS_LIMITS } from '@/lib/diagnosis-validation';
import { getSymptomStarterText } from '@/lib/symptom-starters';
import type { DiagnosisIntakeInitialValues } from '@/types/diagnosis';

export type StickerFieldStatus = 'DETECTED' | 'UNCERTAIN' | 'NOT_FOUND';

export interface StickerField {
  value: string | null;
  status: StickerFieldStatus;
  candidates: string[];
}

export interface StickerScanResult {
  brand: StickerField;
  modelNumber: StickerField;
  /** Backend-written guidance (e.g. retake advice) or null. */
  message: string | null;
}

/** The backend never returns more than three suggestions per field. */
export const MAX_STICKER_SUGGESTIONS = 3;
/** Upper bound for backend guidance text carried to the intake form. */
const MAX_SCAN_NOTE_LENGTH = 300;
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F-\u009F]/;

/** A reading is usable only if it would pass the intake form's own validation. */
function cleanReading(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string' || CONTROL_CHARACTERS.test(value)) return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= maxLength ? trimmed : null;
}

function uniqueReadings(values: readonly unknown[], maxLength: number): string[] {
  const readings: string[] = [];
  for (const value of values) {
    const reading = cleanReading(value, maxLength);
    if (reading && !readings.includes(reading)) readings.push(reading);
    if (readings.length >= MAX_STICKER_SUGGESTIONS) break;
  }
  return readings;
}

function parseField(raw: unknown, maxLength: number): StickerField | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const candidates = Array.isArray(record.candidates) ? uniqueReadings(record.candidates, maxLength) : [];

  switch (record.status) {
    case 'DETECTED': {
      const value = cleanReading(record.value, maxLength);
      // A detected value that would fail intake validation is treated as not found.
      return value ? { value, status: 'DETECTED', candidates: [value] } : { value: null, status: 'NOT_FOUND', candidates: [] };
    }
    case 'UNCERTAIN':
      return candidates.length > 0
        ? { value: null, status: 'UNCERTAIN', candidates }
        : { value: null, status: 'NOT_FOUND', candidates: [] };
    case 'NOT_FOUND':
      return { value: null, status: 'NOT_FOUND', candidates: [] };
    default:
      return null;
  }
}

/**
 * Validates the `data` of a POST /ocr/sticker response. Returns null when the
 * shape is not the documented contract, so the screen can show an error
 * instead of trusting an unexpected payload.
 */
export function parseStickerScanResult(data: unknown): StickerScanResult | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  const brand = parseField(record.brand, DIAGNOSIS_LIMITS.brand);
  const modelNumber = parseField(record.modelNumber, DIAGNOSIS_LIMITS.modelNumber);
  if (!brand || !modelNumber) return null;
  const message =
    typeof record.message === 'string' && record.message.trim()
      ? record.message.trim().slice(0, MAX_SCAN_NOTE_LENGTH)
      : null;
  return { brand, modelNumber, message };
}

/** Route params for /diagnose/new after a scan. Only bounded, validated text. */
export interface StickerIntakeParams {
  [key: string]: string;
  source: 'sticker';
}

// Suggestions travel as one newline-separated param: validated readings can
// never contain a newline (control characters are rejected).
const SUGGESTION_SEPARATOR = '\n';

export function toStickerIntakeParams(result: StickerScanResult): StickerIntakeParams {
  const params: StickerIntakeParams = { source: 'sticker' };
  if (result.brand.status === 'DETECTED' && result.brand.value) params.brand = result.brand.value;
  if (result.modelNumber.status === 'DETECTED' && result.modelNumber.value) {
    params.modelNumber = result.modelNumber.value;
  }
  if (result.brand.status === 'UNCERTAIN') params.brandSuggestions = result.brand.candidates.join(SUGGESTION_SEPARATOR);
  if (result.modelNumber.status === 'UNCERTAIN') {
    params.modelNumberSuggestions = result.modelNumber.candidates.join(SUGGESTION_SEPARATOR);
  }
  if (result.message) params.scanNote = result.message;
  return params;
}

type RawParam = string | string[] | undefined;

function firstParam(value: RawParam): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function suggestionsParam(value: RawParam, maxLength: number): string[] {
  const raw = firstParam(value);
  return raw ? uniqueReadings(raw.split(SUGGESTION_SEPARATOR), maxLength) : [];
}

/**
 * Re-validates /diagnose/new route params, which any deep link could supply.
 * Invalid values are dropped rather than prefilled.
 */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A route id param is usable only if it has the shape of a UUID (ownership is the backend's job). */
export function parseApplianceIdParam(value: RawParam): string | null {
  const id = firstParam(value)?.trim();
  return id && UUID_PATTERN.test(id) ? id : null;
}

export function parseIntakeParams(params: Record<string, RawParam>): DiagnosisIntakeInitialValues {
  const fromSticker = firstParam(params.source) === 'sticker';
  const brand = cleanReading(firstParam(params.brand), DIAGNOSIS_LIMITS.brand);
  const modelNumber = cleanReading(firstParam(params.modelNumber), DIAGNOSIS_LIMITS.modelNumber);
  // Home's "Start by common issue" chips pass a key (never free text) for a symptom starter.
  const starter = getSymptomStarterText(firstParam(params.starter));
  const applianceId = parseApplianceIdParam(params.applianceId);
  const values: DiagnosisIntakeInitialValues = {
    brand,
    modelNumber,
    ...(starter ? { symptom: starter } : {}),
    ...(applianceId ? { applianceId } : {}),
  };
  // Saved-appliance mode never uses sticker data; the identity comes from the saved row.
  if (applianceId || !fromSticker) return values;

  const note = firstParam(params.scanNote);
  return {
    ...values,
    fromSticker: true,
    // A prefilled value makes suggestions for the same field redundant.
    brandSuggestions: brand ? [] : suggestionsParam(params.brandSuggestions, DIAGNOSIS_LIMITS.brand),
    modelNumberSuggestions: modelNumber
      ? []
      : suggestionsParam(params.modelNumberSuggestions, DIAGNOSIS_LIMITS.modelNumber),
    scanNote: note && !CONTROL_CHARACTERS.test(note) ? note.trim().slice(0, MAX_SCAN_NOTE_LENGTH) : null,
  };
}

/** True when the scan produced nothing the user could use. */
export function isEmptyScan(result: StickerScanResult): boolean {
  return result.brand.status === 'NOT_FOUND' && result.modelNumber.status === 'NOT_FOUND';
}

/** User-facing upload/scan failure text from an API error code and status. */
export function stickerScanErrorMessage(code: string, status: number): string {
  switch (code) {
    case 'NETWORK_ERROR':
      return 'We could not reach Fix-It to read your photo. Check your connection and try again.';
    case 'API_NOT_CONFIGURED':
      return 'Fix-It is not configured to reach the API yet. Enter the details yourself for now.';
    case 'VALIDATION_ERROR':
      return 'That photo could not be read. Try another photo, or enter the details yourself.';
    case 'RATE_LIMITED':
      return 'Too many photos in a short time. Wait a moment and try again.';
    case 'OCR_BUSY':
      return 'The photo reader is busy right now. Try again in a moment.';
    case 'OCR_STICKER_DISABLED':
      return 'Reading stickers is not available right now. Enter the details yourself.';
    case 'UNAUTHORIZED':
      return 'Your session has expired. Please sign in again.';
    case 'REQUEST_NOT_SENT':
      return 'Your photo could not be sent. Try again, or enter the details yourself.';
    case 'PHOTO_PREPARATION_FAILED':
      return 'That photo could not be prepared for upload. Try another photo, or enter the details yourself.';
    case 'INVALID_RESPONSE':
      return 'We could not understand the scan result. Try again, or enter the details yourself.';
    default:
      if (status === 429) return 'Too many photos in a short time. Wait a moment and try again.';
      return 'We could not read your photo right now. Try again, or enter the details yourself.';
  }
}

/** Whether retrying the same photo could help (vs. needing a new photo or manual entry). */
export function isRetryableScanError(code: string, status: number): boolean {
  if (
    code === 'NETWORK_ERROR' ||
    code === 'REQUEST_NOT_SENT' ||
    code === 'RATE_LIMITED' ||
    code === 'OCR_BUSY' ||
    code === 'INVALID_RESPONSE'
  ) {
    return true;
  }
  return status >= 500 && code !== 'OCR_STICKER_DISABLED';
}
