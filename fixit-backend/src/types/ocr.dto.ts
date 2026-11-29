export type OcrDetectionStatus = 'DETECTED' | 'AMBIGUOUS' | 'UNREADABLE';

// Detection is advisory only: the client must let the user confirm or correct
// the code before passing it to the diagnosis flow.
export interface OcrDetectionData {
  status: OcrDetectionStatus;
  code: string | null;
  candidates: string[];
  message: string | null;
  // Tesseract's page-level confidence (0-100). It is a rough OCR quality hint,
  // not a probability that a candidate code is correct.
  ocrConfidence: number;
}

// Model-sticker OCR (POST /ocr/sticker). Each field is reported independently
// and is advisory: the client must let the user review it before diagnosis.
// - DETECTED: read consistently; `value` is set and also the only candidate.
// - UNCERTAIN: read, but not reliably; `value` is null and readings are offered
//   as `candidates` for the user to choose from or ignore.
// - NOT_FOUND: nothing usable; `value` is null and `candidates` is empty.
export type StickerFieldStatus = 'DETECTED' | 'UNCERTAIN' | 'NOT_FOUND';

export interface StickerField {
  value: string | null;
  status: StickerFieldStatus;
  candidates: string[];
}

export interface StickerScanData {
  brand: StickerField;
  modelNumber: StickerField;
  /** User-facing guidance (e.g. retake advice), or null when none is needed. */
  message: string | null;
}
