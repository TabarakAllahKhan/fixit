import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import Tesseract from 'tesseract.js';
import type { StickerScanData } from '../types/ocr.dto.js';
import { HttpError } from '../utils/httpError.js';
import { extractStickerData, type OcrPass, type OcrWord } from './sticker-extraction.js';

// Model-sticker OCR (brand + model number). Local only: the photo is never
// sent to an external provider and never persisted.

export interface StickerVariant {
  /** Single-channel PNG. */
  png: Buffer;
  binarized: boolean;
}

export interface PreparedStickerImage {
  variants: StickerVariant[];
  /** Long edge of the original (orientation-corrected) photo, in pixels. */
  originalLongEdge: number;
}

/** Engine boundary, so another OCR engine can be added without changing the endpoint. */
export interface StickerOcrEngine {
  /**
   * Runs OCR passes over the prepared image. Must stop all work (including a
   * pass already running) by `deadline` (epoch ms) and return the passes that
   * completed before it.
   */
  readPasses(image: PreparedStickerImage, budget: { deadline: number }): Promise<OcrPass[]>;
}

// ---- Resource limits --------------------------------------------------------
// The 5 MB upload limit (middleware/upload.ts) bounds the compressed size only;
// these bound the decoded image. Dimensions are read from the header before
// any pixel is decoded, so oversized images are rejected without allocating.
export const MAX_IMAGE_SIDE = 10_000;
export const MAX_IMAGE_PIXELS = 40_000_000;
// The photo is downscaled once at decode to this long edge (shrink-on-load for
// JPEG), so later steps never hold a full-resolution copy in memory.
const WORKING_LONG_EDGE = 1400;
// Photos smaller than this get an advisory "closer photo" hint. Never a block.
export const LOW_RESOLUTION_LONG_EDGE = 800;

// ---- Preprocessing ----------------------------------------------------------
// Measured on the first real sticker photo (see CONTEXT.md): every single
// variant misread the model at least once, so no single pass is trusted and
// extractStickerData requires broad agreement. Long edges are normalised
// (small photos upscaled, large ones downscaled), converted to greyscale and
// contrast-stretched; half the variants are also binarised. Not tuned to any
// particular image's text.
const TARGET_LONG_EDGES = [1000, 1400] as const;
const BINARY_THRESHOLD = 110;
const LAYOUTS = [
  { layout: 'sparse', psm: Tesseract.PSM.SPARSE_TEXT },
  { layout: 'auto', psm: Tesseract.PSM.AUTO },
] as const;

// ---- Time and CPU limits ----------------------------------------------------
/** Hard deadline for OCR of one photo. Running work is killed when it passes. */
export const STICKER_OCR_DEADLINE_MS = 10_000;
/** Concurrent sticker scans per process; further requests get 503 at once. */
export const MAX_CONCURRENT_STICKER_SCANS = 2;

export const IMAGE_UNREADABLE_MESSAGE = 'image: The file could not be read as an image';
export const IMAGE_TOO_LARGE_MESSAGE = `image: The image is too large. Use a photo of at most ${MAX_IMAGE_PIXELS / 1_000_000} megapixels`;
export const OCR_BUSY_MESSAGE = 'Sticker scanning is busy right now. Please try again in a moment, or enter the details manually.';

/** Decodes, orients and preprocesses the upload. Throws a 400 for undecodable or oversized images. */
export async function prepareStickerImage(filePath: string): Promise<PreparedStickerImage> {
  const open = () => sharp(filePath, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'error' });

  let width: number;
  let height: number;
  try {
    // Header only, no pixel decode, so the pixel limit is checked below with a
    // specific message; decoding (open()) still enforces limitInputPixels.
    const meta = await sharp(filePath, { limitInputPixels: false }).metadata();
    if (!meta.width || !meta.height) throw new Error('no dimensions');
    // EXIF orientations 5-8 swap the sides; the limits below are symmetric.
    width = meta.width;
    height = meta.height;
  } catch {
    throw new HttpError(400, 'VALIDATION_ERROR', IMAGE_UNREADABLE_MESSAGE);
  }
  if (width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE || width * height > MAX_IMAGE_PIXELS) {
    throw new HttpError(400, 'VALIDATION_ERROR', IMAGE_TOO_LARGE_MESSAGE);
  }

  let working: Buffer;
  try {
    working = await open()
      .rotate() // apply EXIF orientation; output carries no metadata
      .resize({ width: WORKING_LONG_EDGE, height: WORKING_LONG_EDGE, fit: 'inside', withoutEnlargement: true })
      // Drop transparency onto white so OCR sees one opaque grey channel.
      .flatten({ background: '#ffffff' })
      .grayscale()
      .toColourspace('b-w')
      .png()
      .toBuffer();
  } catch {
    throw new HttpError(400, 'VALIDATION_ERROR', IMAGE_UNREADABLE_MESSAGE);
  }

  const variants: StickerVariant[] = [];
  for (const target of TARGET_LONG_EDGES) {
    const base = () =>
      sharp(working)
        .resize({ width: target, height: target, fit: 'inside', kernel: 'lanczos3' })
        .normalise()
        .toColourspace('b-w');
    variants.push({ png: await base().png().toBuffer(), binarized: false });
    variants.push({ png: await base().threshold(BINARY_THRESHOLD).png().toBuffer(), binarized: true });
  }
  return { variants, originalLongEdge: Math.max(width, height) };
}

function wordsFromBlocks(blocks: unknown): OcrWord[] {
  const words: OcrWord[] = [];
  if (!Array.isArray(blocks)) return words;
  for (const block of blocks as Array<{ paragraphs?: Array<{ lines?: Array<{ words?: unknown[] }> }> }>) {
    for (const paragraph of block?.paragraphs ?? []) {
      for (const line of paragraph?.lines ?? []) {
        for (const raw of line?.words ?? []) {
          const word = raw as { text?: unknown; confidence?: unknown; bbox?: Partial<Record<'x0' | 'y0' | 'x1' | 'y1', unknown>> };
          const box = word.bbox;
          if (
            typeof word.text !== 'string' ||
            !box ||
            ![box.x0, box.y0, box.x1, box.y1].every((n) => typeof n === 'number' && Number.isFinite(n))
          ) {
            continue;
          }
          words.push({
            text: word.text,
            confidence: typeof word.confidence === 'number' ? word.confidence : 0,
            bbox: { x0: box.x0 as number, y0: box.y0 as number, x1: box.x1 as number, y1: box.y1 as number },
          });
        }
      }
    }
  }
  return words;
}

const TESSDATA_CACHE_DIR = join(tmpdir(), 'fixit-ocr-tessdata');
const TIMED_OUT = Symbol('timed out');

/**
 * Local Tesseract engine. One worker per request. Every await races the
 * deadline; when it passes, the worker thread is terminated, which stops a
 * recognition already in progress and releases its CPU.
 */
export const tesseractStickerEngine: StickerOcrEngine = {
  async readPasses(image, { deadline }) {
    const passes: OcrPass[] = [];
    if (Date.now() >= deadline) return passes;
    let timer: NodeJS.Timeout | undefined;
    const expired = new Promise<typeof TIMED_OUT>((resolve) => {
      timer = setTimeout(() => resolve(TIMED_OUT), Math.max(0, deadline - Date.now()));
    });
    // Abandoned promises must not surface as unhandled rejections after the worker is killed.
    const race = <T>(work: Promise<T>) => {
      work.catch(() => undefined);
      return Promise.race([work, expired]);
    };

    let worker: Tesseract.Worker | null = null;
    try {
      await mkdir(TESSDATA_CACHE_DIR, { recursive: true });
      const creating = Tesseract.createWorker('eng', Tesseract.OEM.LSTM_ONLY, { cachePath: TESSDATA_CACHE_DIR });
      const created = await race(creating);
      if (created === TIMED_OUT) {
        // The worker may still start later; kill it as soon as it does.
        void creating.then((late) => late.terminate()).catch(() => undefined);
        return passes;
      }
      worker = created;

      // Layouts alternate per variant so a run cut short by the deadline still
      // mixes pipelines (each pass's profile is recorded either way).
      for (const variant of image.variants) {
        for (const { layout, psm } of LAYOUTS) {
          // Already-settled work can beat the timer in a race; check the clock too.
          if (Date.now() >= deadline) return passes;
          if ((await race(worker.setParameters({ tessedit_pageseg_mode: psm }))) === TIMED_OUT) return passes;
          const result = await race(worker.recognize(variant.png, {}, { blocks: true }));
          if (result === TIMED_OUT) return passes;
          const data = result.data;
          passes.push({
            text: typeof data?.text === 'string' ? data.text : '',
            words: wordsFromBlocks(data?.blocks),
            profile: { layout, binarized: variant.binarized },
          });
        }
      }
      return passes;
    } finally {
      clearTimeout(timer);
      if (worker) await worker.terminate().catch(() => undefined);
    }
  },
};

let activeScans = 0;

/** Test hook: current number of scans holding a concurrency slot. */
export function activeStickerScans(): number {
  return activeScans;
}

/**
 * Reads brand and model number from a sticker photo at `filePath`. Advisory
 * result. Bounded by MAX_CONCURRENT_STICKER_SCANS and the OCR deadline; passes
 * cut off by the deadline are simply missing, which the DETECTED rule treats
 * conservatively (fewer passes cannot reach DETECTED more easily).
 */
export async function scanSticker(
  filePath: string,
  engine: StickerOcrEngine = tesseractStickerEngine,
  options: { deadlineMs?: number } = {},
): Promise<StickerScanData> {
  if (activeScans >= MAX_CONCURRENT_STICKER_SCANS) {
    throw new HttpError(503, 'OCR_BUSY', OCR_BUSY_MESSAGE);
  }
  activeScans += 1;
  try {
    const image = await prepareStickerImage(filePath);
    const deadline = Date.now() + (options.deadlineMs ?? STICKER_OCR_DEADLINE_MS);
    const passes = await engine.readPasses(image, { deadline });
    return extractStickerData(passes, { lowResolution: image.originalLongEdge < LOW_RESOLUTION_LONG_EDGE });
  } finally {
    activeScans -= 1;
  }
}
