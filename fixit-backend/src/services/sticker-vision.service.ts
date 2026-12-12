import { env } from '../config/env.js';
import type { StickerScanData } from '../types/ocr.dto.js';
import { HttpError } from '../utils/httpError.js';
import { createChatCompletion } from './groq.service.js';
import { buildVisionRequest, encodeVisionImage, extractionSchema, jpegDataUrl, toStickerScanData } from './sticker-vision.js';

// Primary sticker OCR when OCR_STICKER_PROVIDER=groq. One request per scan, no
// retries. Any failure is reported as a fixed reason so the caller can fall back
// to local OCR. The image, the response and the extracted text are never logged.

export type VisionFailure =
  | 'NOT_CONFIGURED'
  | 'DAILY_LIMIT'
  | 'COOLDOWN'
  | 'IMAGE_PREPARATION'
  | 'TIMEOUT'
  | 'RATE_LIMIT'
  | 'AUTH'
  | 'REJECTED'
  | 'SERVER'
  | 'PROVIDER_ERROR'
  | 'UNEXPECTED_OUTPUT'
  | 'MALFORMED_JSON'
  | 'INVALID_SCHEMA'
  | 'INTERNAL';

export interface VisionOutcome {
  /** null means the caller must use local OCR; `failure` then says why. */
  result: StickerScanData | null;
  failure: VisionFailure | null;
  /** null when no request was sent. */
  latencyMs: number | null;
  usage: { inputTokens: number; outputTokens: number } | null;
  /** Requests sent today (UTC) by this process. */
  dailyCount: number;
}

/** No request is sent for this long after a 429. */
export const VISION_COOLDOWN_MS = 60_000;

// In memory and per process: a restart resets both, and other instances or
// other users of the same key are not counted. A best-effort guard, not an
// account-wide spending limit.
let day = '';
let sentToday = 0;
let cooldownUntil = 0;

/** Test hook. */
export function resetVisionLimits(): void {
  day = '';
  sentToday = 0;
  cooldownUntil = 0;
}

/** Why no request may be sent now, or null. Also starts a new day's count. */
function blockedBy(): VisionFailure | null {
  if (!env.GROQ_API_KEY) return 'NOT_CONFIGURED';
  const today = new Date().toISOString().slice(0, 10);
  if (day !== today) {
    day = today;
    sentToday = 0;
  }
  if (sentToday >= env.OCR_VISION_DAILY_LIMIT) return 'DAILY_LIMIT';
  return Date.now() < cooldownUntil ? 'COOLDOWN' : null;
}

function reasonFor(error: unknown, latencyMs: number): VisionFailure {
  const code = error instanceof HttpError ? error.code : undefined;
  if (code === 'AI_RATE_LIMITED') return 'RATE_LIMIT';
  if (code === 'AI_NOT_CONFIGURED') return 'AUTH';
  if (code === 'AI_PROVIDER_REJECTED') return 'REJECTED';
  if (code === 'AI_PROVIDER_UNAVAILABLE') return 'SERVER';
  // The SDK's abort error is not always recognisable by name, so a request that
  // used its whole time budget also counts as a timeout.
  if (code === 'AI_TIMEOUT' || latencyMs >= env.OCR_VISION_TIMEOUT_MS) return 'TIMEOUT';
  return 'PROVIDER_ERROR';
}

export async function readStickerWithVision(filePath: string, options: { lowResolution: boolean }): Promise<VisionOutcome> {
  let latencyMs: number | null = null;
  let usage: VisionOutcome['usage'] = null;
  const done = (result: StickerScanData | null, failure: VisionFailure | null): VisionOutcome => ({
    result,
    failure,
    latencyMs,
    usage,
    dailyCount: sentToday,
  });

  try {
    const blocked = blockedBy();
    if (blocked) return done(null, blocked);

    let dataUrl: string;
    try {
      dataUrl = jpegDataUrl((await encodeVisionImage(filePath, { failOn: 'error' })).data);
    } catch {
      return done(null, 'IMAGE_PREPARATION');
    }

    // Checked again with the count in one step: another scan may have sent
    // while this image was being prepared.
    const blockedNow = blockedBy();
    if (blockedNow) return done(null, blockedNow);
    sentToday += 1;

    const started = Date.now();
    let completion: Awaited<ReturnType<typeof createChatCompletion>>;
    try {
      completion = await createChatCompletion(buildVisionRequest(env.OCR_VISION_MODEL, dataUrl), undefined, {
        timeoutMs: env.OCR_VISION_TIMEOUT_MS,
        maxRetries: 0,
        // Provider error bodies can quote sticker text.
        logFailures: false,
      });
    } catch (error) {
      latencyMs = Date.now() - started;
      const reason = reasonFor(error, latencyMs);
      if (reason === 'RATE_LIMIT') cooldownUntil = Date.now() + VISION_COOLDOWN_MS;
      return done(null, reason);
    }
    latencyMs = Date.now() - started;
    if (completion.usage) {
      usage = { inputTokens: completion.usage.prompt_tokens, outputTokens: completion.usage.completion_tokens };
    }

    const choice = completion.choices?.[0];
    const raw = choice?.message?.content;
    if (!raw || choice.finish_reason !== 'stop' || choice.message.tool_calls?.length) return done(null, 'UNEXPECTED_OUTPUT');
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return done(null, 'MALFORMED_JSON');
    }
    const extraction = extractionSchema.safeParse(json);
    if (!extraction.success) return done(null, 'INVALID_SCHEMA');
    return done(toStickerScanData(extraction.data, options), null);
  } catch {
    return done(null, 'INTERNAL');
  }
}
