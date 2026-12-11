import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import type { StickerScanData } from '../types/ocr.dto.js';
import { findKnownBrands } from '../utils/manufacturerDomains.js';
import { labelKey, MODEL_LABELS, normalizeModelToken, tableModelReadings, type OcrPass } from './sticker-extraction.js';

// Sticker OCR troubleshooting diagnostic. Development only, one line per scan.
// Counts, booleans, statuses, timing and known-brand keys only: never OCR text,
// model strings, image bytes, paths or user data.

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
