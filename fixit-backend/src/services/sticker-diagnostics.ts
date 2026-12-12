import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import type { StickerScanData } from '../types/ocr.dto.js';
import { findKnownBrands } from '../utils/manufacturerDomains.js';
import { labelKey, MODEL_LABELS, normalizeModelToken, tableModelReadings, type OcrPass } from './sticker-extraction.js';
import type { VisionOutcome } from './sticker-vision.service.js';

// Sticker OCR diagnostics: a provider line for every scan, and a Tesseract
// troubleshooting line in development. Counts, booleans, statuses, fixed
// reasons, timing and known-brand keys only: never OCR text, model strings,
// image bytes, paths or user data.

export type FallbackOutcome = 'ran' | 'skipped_time' | 'skipped_normal_model' | 'slot_busy' | 'no_table' | 'error';

export interface FallbackReport {
  outcome: FallbackOutcome;
  /** Time left before the OCR deadline when the fallback was considered. */
  msLeft: number;
  /** null when table detection never gave an answer. */
  tableDetected: boolean | null;
}

/** Whether a word is a model label, alone or glued to its value ("MODEL:..."). */
const isLabelWord = (text: string) =>
  MODEL_LABELS.has(labelKey(text)) || [...text.matchAll(/[:.#]+/g)].some((m) => MODEL_LABELS.has(labelKey(text.slice(0, m.index))));

/** Whether a word looks like a model number, with or without a label near it. */
const isModelShaped = (text: string) => normalizeModelToken(text.replace(/\([A-Za-z0-9]{1,3}\)[^A-Za-z0-9]*$/, '')) !== null;

function describeFallbackPass(pass: OcrPass, accepted: string[]) {
  return {
    layout: pass.profile.layout,
    brandKeys: findKnownBrands(pass.text).map((match) => match.key),
    modelLabelSeen: pass.words.some((word) => isLabelWord(word.text)),
    modelShapedWords: pass.words.filter((word) => isModelShaped(word.text)).length,
    modelsAccepted: accepted.length,
  };
}

export interface StickerScanOutcome {
  originalLongEdge: number;
  /** Missing when the engine stopped before it considered the fallback. */
  fallback: FallbackReport | undefined;
  passes: OcrPass[];
  /** Missing when the scan failed. */
  result: StickerScanData | undefined;
}

export interface StickerProviderOutcome {
  /** The reader that produced (or failed to produce) the answer. */
  provider: 'groq' | 'tesseract';
  /** Missing when Vision was not tried (Tesseract-only mode). */
  vision: Omit<VisionOutcome, 'result'> | undefined;
  /** null when Tesseract did not run. */
  tesseractMs: number | null;
  /** Missing when the scan failed. */
  result: StickerScanData | undefined;
}

/** Logs which reader answered, in every environment. Never throws. */
export function logStickerProviderDiagnostic({ provider, vision, tesseractMs, result }: StickerProviderOutcome): void {
  try {
    console.log(
      '[ocr-sticker:provider]',
      JSON.stringify({
        provider,
        fallback: vision !== undefined && provider === 'tesseract',
        reason: vision?.failure ?? null,
        visionMs: vision?.latencyMs ?? null,
        tesseractMs,
        inputTokens: vision?.usage?.inputTokens ?? null,
        outputTokens: vision?.usage?.outputTokens ?? null,
        brandStatus: result?.brand.status ?? null,
        modelStatus: result?.modelNumber.status ?? null,
        visionRequestsToday: vision?.dailyCount ?? null,
      }),
    );
  } catch {
    // Diagnostics are best effort.
  }
}

/** Logs one scan. Never throws, so it cannot change the outcome of a scan. */
export function logStickerScanDiagnostic({ originalLongEdge, fallback, passes, result }: StickerScanOutcome): void {
  if (env.NODE_ENV !== 'development') return;
  try {
    const table = passes.filter((pass) => pass.tableFallback);
    const accepted = tableModelReadings(table);
    console.log(
      '[ocr-sticker:scan]',
      JSON.stringify({
        scanId: randomUUID().slice(0, 8),
        longEdge: originalLongEdge,
        // Without a report, the engine either failed or ran out of time first.
        fallback: fallback?.outcome ?? (result ? 'skipped_time' : 'error'),
        msLeft: fallback?.msLeft ?? null,
        tableDetected: fallback?.tableDetected ?? null,
        fallbackPasses: table.map((pass, i) => describeFallbackPass(pass, accepted[i])),
        brandStatus: result?.brand.status ?? null,
        modelStatus: result?.modelNumber.status ?? null,
      }),
    );
  } catch {
    // Diagnostics are best effort.
  }
}
