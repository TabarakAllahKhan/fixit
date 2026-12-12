import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp, { type Sharp } from 'sharp';
import Tesseract from 'tesseract.js';
import type { StickerScanData } from '../types/ocr.dto.js';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';
import {
  logStickerProviderDiagnostic,
  logStickerScanDiagnostic,
  type FallbackOutcome,
  type FallbackReport,
} from './sticker-diagnostics.js';
import { extractStickerData, modelReadingsFromPass, type OcrPass, type OcrWord } from './sticker-extraction.js';
import { hasReadableWord, lacksLocatingWords, MAX_CROP_LONG_EDGE, planCrop, type ImageSize } from './sticker-roi.js';
import { cleanTableImage } from './sticker-table.js';
import { readStickerWithVision, type VisionOutcome } from './sticker-vision.service.js';

// Model-sticker OCR (brand + model number). With OCR_STICKER_PROVIDER=groq the
// photo is sent to Groq Vision first and Tesseract is the fallback; otherwise it
// is read locally and never leaves the server. Never persisted.

export interface StickerVariant {
  /** Single-channel PNG. */
  png: Buffer;
  binarized: boolean;
  width: number;
  height: number;
}

/** Builds one crop variant, only when it is about to be read; null once the scan has stopped. */
export type LazyStickerVariant = () => Promise<StickerVariant | null>;

/** The words of the first full-frame pass and the size of the image it read. */
export interface StickerLocator extends ImageSize {
  words: OcrWord[];
}

export interface PreparedStickerImage {
  /** Full-frame variants. The first one is also the first locator. */
  variants: StickerVariant[];
  /** Long edge of the original (orientation-corrected) photo, in pixels. */
  originalLongEdge: number;
  /**
   * Higher-resolution variants of the region holding the printed text, in reading
   * order, or null when the full frame should be read. Reads the photo again only
   * if a crop is worthwhile.
   */
  refine?: (locator: StickerLocator, budget: { deadline: number }) => Promise<LazyStickerVariant[] | null>;
  /**
   * The largest full frame with its table lines removed, or null when it has no
   * table, the crop slot is taken by another scan, or the deadline passes.
   */
  removeTableLines?: (budget: { deadline: number; onSlotBusy?: () => void }) => Promise<StickerVariant | null>;
  /** Stops refinement, resolves once it no longer touches the photo file, and gives up the crop slot. */
  release?: () => Promise<void>;
}

/** Engine boundary, so another OCR engine can be added without changing the endpoint. */
export interface StickerOcrEngine {
  /**
   * Runs OCR passes over the prepared image. Must stop all work (including a
   * pass already running) by `deadline` (epoch ms) and return the passes that
   * completed before it.
   */
  readPasses(
    image: PreparedStickerImage,
    budget: { deadline: number; onFallback?: (report: FallbackReport) => void },
  ): Promise<OcrPass[]>;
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

// ---- High-resolution crop ----------------------------------------------------
// For distant photos: the sticker region (sticker-roi.ts) is re-read from a
// larger decode. "Plain" crop variants are enhanced but never thresholded.
const CROP_OUTPUT_SHARES = [0.8, 1] as const;
const CLAHE_TILE = 64;
const SHARPEN_SIGMA = 1;
/** Crop passes after which a crop that read no word at all is abandoned. */
const CROP_PROBE_PASSES = 2;

// ---- Table-line fallback -----------------------------------------------------
// Runs only when normal OCR read no model at all: one cleaned image
// (sticker-table.ts), read once per layout.
/** Not started with less time than this left before the deadline. */
export const TABLE_FALLBACK_MIN_MS = 3_000;

// ---- Time and CPU limits ----------------------------------------------------
/** Hard deadline for OCR of one photo. Running work is killed when it passes. */
export const STICKER_OCR_DEADLINE_MS = 10_000;
/** Concurrent sticker scans per process; further requests get 503 at once. */
export const MAX_CONCURRENT_STICKER_SCANS = 2;

export const IMAGE_UNREADABLE_MESSAGE = 'image: The file could not be read as an image';
export const IMAGE_TOO_LARGE_MESSAGE = `image: The image is too large. Use a photo of at most ${MAX_IMAGE_PIXELS / 1_000_000} megapixels`;
export const OCR_BUSY_MESSAGE = 'Sticker scanning is busy right now. Please try again in a moment, or enter the details manually.';

const openPhoto = (filePath: string) => sharp(filePath, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'error' });

/** Decodes the photo upright, in one opaque grey channel, no larger than `longEdge`. */
function decodeGrey(filePath: string, longEdge: number) {
  return (
    openPhoto(filePath)
      .rotate() // apply EXIF orientation; output carries no metadata
      .resize({ width: longEdge, height: longEdge, fit: 'inside', withoutEnlargement: true })
      // Drop transparency onto white so OCR sees one opaque grey channel.
      .flatten({ background: '#ffffff' })
      .grayscale()
      .toColourspace('b-w')
  );
}

async function toVariant(image: Sharp, binarized: boolean): Promise<StickerVariant> {
  const { data, info } = await image.png().toBuffer({ resolveWithObject: true });
  return { png: data, binarized, width: info.width, height: info.height };
}

// Cropping is the memory peak (two at once exceeded 512 MB when measured), so
// only one scan per process may crop. Others never wait: they read the full frame.
// Table-line removal shares the slot and is skipped while another scan holds it.
let cropSlotTaken = false;

/**
 * Crop variants (80% and 100% of the planned size, each plain and binarised), or
 * null when no crop is worthwhile, `claimSlot` refuses, or `stopped` becomes
 * true. The photo is decoded here; each variant is built only when asked for.
 * `oriented` is the photo's upright size from its header.
 */
async function cropSticker(
  filePath: string,
  oriented: ImageSize,
  locator: StickerLocator,
  stopped: () => boolean,
  claimSlot: () => boolean,
): Promise<LazyStickerVariant[] | null> {
  // Decide from the header size first, so a close-up is never decoded again.
  const shrink = Math.min(1, MAX_CROP_LONG_EDGE / Math.max(oriented.width, oriented.height));
  const expected = { width: Math.round(oriented.width * shrink), height: Math.round(oriented.height * shrink) };
  if (stopped() || !planCrop(locator.words, locator, expected) || !claimSlot()) return null;

  // The only read of the file; everything after it works on these pixels.
  const { data, info } = await decodeGrey(filePath, MAX_CROP_LONG_EDGE).raw().toBuffer({ resolveWithObject: true });
  const plan = planCrop(locator.words, locator, info);
  if (!plan || stopped()) return null;
  const { left, top, width, height } = plan;

  return CROP_OUTPUT_SHARES.flatMap((share): LazyStickerVariant[] => {
    const target = Math.round(plan.outputLongEdge * share);
    let built: Promise<StickerVariant> | undefined;
    // Built once: the binarised variant of the same size is made from it.
    const plain = () =>
      (built ??= toVariant(
        sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
          .extract({ left, top, width, height })
          .resize({ width: target, height: target, fit: 'inside', kernel: 'lanczos3' })
          .clahe({ width: CLAHE_TILE, height: CLAHE_TILE })
          .sharpen({ sigma: SHARPEN_SIGMA })
          .normalise()
          .toColourspace('b-w'),
        false,
      ));
    // A separate step, so thresholding sees the enhanced pixels.
    const binarised = async () => {
      const { png } = await plain();
      return stopped() ? null : toVariant(sharp(png).threshold(BINARY_THRESHOLD).toColourspace('b-w'), true);
    };
    return [plain, binarised];
  });
}

/** Size from the header only. Throws a 400 for unreadable or oversized images. */
async function readImageHeader(filePath: string) {
  let width: number;
  let height: number;
  let sideways: boolean;
  try {
    // Header only, no pixel decode, so the pixel limit is checked below with a
    // specific message; decoding (open()) still enforces limitInputPixels.
    const meta = await sharp(filePath, { limitInputPixels: false }).metadata();
    if (!meta.width || !meta.height) throw new Error('no dimensions');
    // EXIF orientations 5-8 swap the sides; the limits below are symmetric.
    width = meta.width;
    height = meta.height;
    sideways = (meta.orientation ?? 1) >= 5;
  } catch {
    throw new HttpError(400, 'VALIDATION_ERROR', IMAGE_UNREADABLE_MESSAGE);
  }
  if (width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE || width * height > MAX_IMAGE_PIXELS) {
    throw new HttpError(400, 'VALIDATION_ERROR', IMAGE_TOO_LARGE_MESSAGE);
  }
  return { width, height, sideways };
}

/** Decodes, orients and preprocesses the upload. Throws a 400 for undecodable or oversized images. */
export async function prepareStickerImage(filePath: string): Promise<PreparedStickerImage> {
  const { width, height, sideways } = await readImageHeader(filePath);

  let working: Buffer;
  try {
    working = await decodeGrey(filePath, WORKING_LONG_EDGE).png().toBuffer();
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
    variants.push(await toVariant(base(), false));
    variants.push(await toVariant(base().threshold(BINARY_THRESHOLD), true));
  }

  const oriented = sideways ? { width: height, height: width } : { width, height };
  let released = false;
  let refining: Promise<unknown> = Promise.resolve();
  let holdsCropSlot = false;
  const claimCropSlot = () => {
    if (cropSlotTaken) return false;
    cropSlotTaken = holdsCropSlot = true;
    return true;
  };
  const freeCropSlot = () => {
    if (holdsCropSlot) cropSlotTaken = holdsCropSlot = false;
  };
  // release() waits for a variant being built, and starts no new one. A failed
  // build means the crop is dropped, so its slot is given back at once.
  const guarded =
    (build: LazyStickerVariant, stopped: () => boolean): LazyStickerVariant =>
    () => {
      if (stopped()) return Promise.resolve(null);
      const work = build().then(
        (variant) => (stopped() ? null : variant),
        (error: unknown) => {
          freeCropSlot();
          throw error;
        },
      );
      refining = Promise.all([refining, work.catch(() => undefined)]);
      return work;
    };
  return {
    variants,
    originalLongEdge: Math.max(width, height),
    refine(locator, { deadline }) {
      const stopped = () => released || Date.now() >= deadline;
      // With variants to read, the slot is kept until release(): the decoded
      // photo and the variants stay in memory while OCR runs. Without them it is
      // freed at once.
      const work = cropSticker(filePath, oriented, locator, stopped, claimCropSlot).then(
        (crop) => {
          if (!crop) {
            freeCropSlot();
            return null;
          }
          return crop.map((build) => guarded(build, stopped));
        },
        (error: unknown) => {
          freeCropSlot();
          throw error;
        },
      );
      refining = work.catch(() => undefined);
      return work;
    },
    removeTableLines({ deadline, onSlotBusy }) {
      const stopped = () => released || Date.now() >= deadline;
      // This scan may already hold the slot because it cropped.
      const alreadyHeld = holdsCropSlot;
      if (stopped()) return Promise.resolve(null);
      if (!alreadyHeld && !claimCropSlot()) {
        onSlotBusy?.();
        return Promise.resolve(null);
      }
      const largest = variants.filter((v) => !v.binarized).reduce((a, b) => (longEdge(b) > longEdge(a) ? b : a));
      // A slot taken here is given back at once if there is nothing to read.
      const giveBack = () => {
        if (!alreadyHeld) freeCropSlot();
      };
      const work = cleanTableImage(largest.png, stopped).then(
        (cleaned) => {
          if (!cleaned) giveBack();
          return cleaned ? { ...cleaned, binarized: true } : null;
        },
        (error: unknown) => {
          giveBack();
          throw error;
        },
      );
      refining = Promise.all([refining, work.catch(() => undefined)]);
      return work;
    },
    async release() {
      released = true;
      await refining;
      freeCropSlot();
    },
  };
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

/** One OCR run per variant and layout, in order. */
const passPlan = (variants: StickerVariant[]) => variants.flatMap((variant) => LAYOUTS.map((profile) => ({ variant, ...profile })));

const longEdge = ({ width, height }: ImageSize) => Math.max(width, height);

/** Crop variants for the words read in `locator`; null if there are none or refinement fails. */
async function tryRefine(
  image: PreparedStickerImage,
  locator: StickerVariant,
  words: OcrWord[],
  deadline: number,
): Promise<LazyStickerVariant[] | null> {
  if (!image.refine || Date.now() >= deadline) return null;
  const { width, height } = locator;
  try {
    return await image.refine({ words, width, height }, { deadline });
  } catch {
    return null;
  }
}

/**
 * Local Tesseract engine. One worker per request. Every await races the
 * deadline; when it passes, the worker thread is terminated, which stops a
 * recognition already in progress and releases its CPU.
 *
 * The first full-frame pass locates the text; if it finds too few words, the
 * larger plain full-frame pass is run early as a second locator. If a crop is
 * worthwhile, the result is made of crop passes only; otherwise, or if the
 * first crop passes read nothing, of full-frame passes only. The two are never
 * mixed: if the deadline passes before any crop pass completes, the result is
 * the locator pass or passes alone, too few for a field to be DETECTED. Crop
 * variants are built one at a time, as they are reached. If none of the passes
 * read a model and enough time is left, up to two passes over the image without
 * its table lines are appended, marked `tableFallback`.
 */
export const tesseractStickerEngine: StickerOcrEngine = {
  async readPasses(image, { deadline, onFallback }) {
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

      const active = worker;
      const runPass = async ({ variant, layout, psm }: ReturnType<typeof passPlan>[number]): Promise<OcrPass | typeof TIMED_OUT> => {
        // Already-settled work can beat the timer in a race; check the clock too.
        if (Date.now() >= deadline) return TIMED_OUT;
        if ((await race(active.setParameters({ tessedit_pageseg_mode: psm }))) === TIMED_OUT) return TIMED_OUT;
        const result = await race(active.recognize(variant.png, {}, { blocks: true }));
        if (result === TIMED_OUT) return TIMED_OUT;
        const data = result.data;
        return {
          text: typeof data?.text === 'string' ? data.text : '',
          words: wordsFromBlocks(data?.blocks),
          profile: { layout, binarized: variant.binarized },
        };
      };

      const readNormalPasses = async (): Promise<OcrPass[]> => {
        // Layouts alternate per variant so a run cut short by the deadline still
        // mixes pipelines (each pass's profile is recorded either way).
        const [first, ...rest] = passPlan(image.variants);
        if (!first) return passes;
        const locator = await runPass(first);
        if (locator === TIMED_OUT) return passes;
        passes.push(locator);

        let crop = await race(tryRefine(image, first.variant, locator.words, deadline));
        if (crop === TIMED_OUT) return passes;

        // Distant text can be too small to locate. The larger plain pass is part
        // of the full frame anyway, so running it early costs nothing extra there.
        const retryJob =
          image.refine && !crop?.length && lacksLocatingWords(locator.words)
            ? rest.find((job) => job.layout === 'sparse' && !job.variant.binarized && longEdge(job.variant) > longEdge(first.variant))
            : undefined;
        let retried: OcrPass | undefined;
        if (retryJob) {
          const pass = await runPass(retryJob);
          if (pass === TIMED_OUT) return passes;
          retried = pass;
          crop = await race(tryRefine(image, retryJob.variant, pass.words, deadline));
          if (crop === TIMED_OUT) return [...passes, retried];
        }
        /** Every locator pass read so far. */
        const locators = () => (retried ? [...passes, retried] : passes);

        if (crop?.length) {
          const cropPasses: OcrPass[] = [];
          // Cut off before any crop pass: report what the locator read instead.
          const cutShort = () => (cropPasses.length ? cropPasses : locators());
          let abandoned = false;
          try {
            for (const build of crop) {
              if (Date.now() >= deadline) return cutShort();
              const variant = await race(build());
              if (variant === TIMED_OUT || !variant) return cutShort();
              for (const job of passPlan([variant])) {
                const pass = await runPass(job);
                if (pass === TIMED_OUT) return cutShort();
                cropPasses.push(pass);
                abandoned = cropPasses.length === CROP_PROBE_PASSES && !cropPasses.some((p) => hasReadableWord(p.words));
                if (abandoned) break;
              }
              if (abandoned) break;
            }
          } catch {
            abandoned = true;
          }
          if (!abandoned) return cropPasses;
        }

        for (const job of rest) {
          // The retry pass was already read; it keeps its planned position.
          if (job === retryJob && retried) {
            passes.push(retried);
            retried = undefined;
            continue;
          }
          const pass = await runPass(job);
          if (pass === TIMED_OUT) break;
          passes.push(pass);
        }
        // Still unplaced only if the deadline cut the loop before its position.
        return locators();
      };

      /** Best effort: any failure leaves the normal result as it was. */
      const readTablePasses = async (normal: OcrPass[]): Promise<OcrPass[]> => {
        const table: OcrPass[] = [];
        const msLeft = deadline - Date.now();
        let tableDetected: boolean | null = null;
        const report = (outcome: FallbackOutcome) => onFallback?.({ outcome, msLeft, tableDetected });
        if (!image.removeTableLines || msLeft < TABLE_FALLBACK_MIN_MS) {
          report(image.removeTableLines ? 'skipped_time' : 'no_table');
          return table;
        }
        if (normal.some((pass) => modelReadingsFromPass(pass).length > 0)) {
          report('skipped_normal_model');
          return table;
        }
        let outcome: FallbackOutcome = 'ran';
        let slotBusy = false;
        try {
          const variant = await race(image.removeTableLines({ deadline, onSlotBusy: () => (slotBusy = true) }));
          if (variant !== TIMED_OUT && variant) {
            tableDetected = true;
            for (const job of passPlan([variant])) {
              const pass = await runPass(job);
              if (pass === TIMED_OUT) break;
              table.push({ ...pass, tableFallback: true });
            }
          } else if (slotBusy) {
            outcome = 'slot_busy';
          } else if (variant === TIMED_OUT || Date.now() >= deadline) {
            outcome = 'skipped_time';
          } else {
            outcome = 'no_table';
            tableDetected = false;
          }
        } catch {
          // Keep whatever was read.
          outcome = 'error';
        }
        report(outcome);
        return table;
      };

      const normal = await readNormalPasses();
      return [...normal, ...(await readTablePasses(normal))];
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
 * Local OCR of one photo, bounded by the OCR deadline; passes cut off by it are
 * simply missing, which the DETECTED rule treats conservatively (fewer passes
 * cannot reach DETECTED more easily).
 */
async function scanWithTesseract(
  filePath: string,
  engine: StickerOcrEngine,
  options: { deadlineMs?: number },
): Promise<StickerScanData> {
  const image = await prepareStickerImage(filePath);
  const deadline = Date.now() + (options.deadlineMs ?? STICKER_OCR_DEADLINE_MS);
  let fallback: FallbackReport | undefined;
  let passes: OcrPass[] = [];
  let result: StickerScanData | undefined;
  try {
    passes = await engine.readPasses(image, { deadline, onFallback: (report) => (fallback = report) });
    result = extractStickerData(passes, { lowResolution: image.originalLongEdge < LOW_RESOLUTION_LONG_EDGE });
    return result;
  } finally {
    logStickerScanDiagnostic({ originalLongEdge: image.originalLongEdge, fallback, passes, result });
    // The caller deletes the upload once this settles.
    await image.release?.();
  }
}

/**
 * Reads brand and model number from a sticker photo at `filePath`. Advisory
 * result. Bounded by MAX_CONCURRENT_STICKER_SCANS. The provider is chosen here:
 * a valid Vision answer is returned as it is (even with nothing found), and any
 * Vision failure gives the unchanged Tesseract result. They are never merged.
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
  let vision: VisionOutcome | undefined;
  let tesseractStarted: number | null = null;
  let result: StickerScanData | undefined;
  try {
    if (env.OCR_STICKER_PROVIDER === 'groq') {
      // The same header and size checks as local OCR, before anything is sent.
      const { width, height } = await readImageHeader(filePath);
      vision = await readStickerWithVision(filePath, { lowResolution: Math.max(width, height) < LOW_RESOLUTION_LONG_EDGE });
      if (vision.result) {
        result = vision.result;
        return result;
      }
    }
    tesseractStarted = Date.now();
    result = await scanWithTesseract(filePath, engine, options);
    return result;
  } finally {
    // Nothing is logged for an upload rejected before either reader started.
    if (vision || tesseractStarted !== null) {
      logStickerProviderDiagnostic({
        provider: vision?.result ? 'groq' : 'tesseract',
        vision,
        tesseractMs: tesseractStarted === null ? null : Date.now() - tesseractStarted,
        result,
      });
    }
    activeScans -= 1;
  }
}
