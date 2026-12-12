import Groq from 'groq-sdk';
import { buildVisionRequest, extractionSchema, type Extraction } from '../../../src/services/sticker-vision.js';
import { BASE_URL, MODEL_ID, TIMEOUT_MS } from './config.js';

// Prompt and schema live in the backend; the POC sends the same request.
export { extractionSchema, PROMPT, RESPONSE_JSON_SCHEMA, type Extraction } from '../../../src/services/sticker-vision.js';

export const buildRequest = (dataUrl: string) => buildVisionRequest(MODEL_ID, dataUrl);

export function createClient(apiKey: string, fetch?: typeof globalThis.fetch): Groq {
  // baseURL and logLevel are pinned so GROQ_BASE_URL / GROQ_LOG cannot redirect
  // the request or log its body.
  return new Groq({ apiKey, baseURL: BASE_URL, maxRetries: 0, timeout: TIMEOUT_MS, logLevel: 'off', ...(fetch ? { fetch } : {}) });
}

export type Failure = 'AUTH' | 'RATE_LIMIT' | 'SERVER' | 'TIMEOUT' | 'UNSUPPORTED_REQUEST' | 'CONNECTION' | 'MALFORMED_JSON' | 'INVALID_SCHEMA' | 'UNEXPECTED_OUTPUT';

export interface CallResult {
  extraction: Extraction | null;
  failure: Failure | null;
  errorMessage: string | null;
  httpStatus: number | null;
  latencyMs: number;
  usage: { inputTokens: number; outputTokens: number } | null;
  rateLimit: Record<string, string>;
  rawOutput: string | null;
}

const RATE_HEADERS = [
  'x-ratelimit-limit-requests',
  'x-ratelimit-limit-tokens',
  'x-ratelimit-remaining-requests',
  'x-ratelimit-remaining-tokens',
  'x-ratelimit-reset-requests',
  'x-ratelimit-reset-tokens',
  'retry-after',
];

function rateLimitHeaders(headers: unknown): Record<string, string> {
  const get = (name: string) => (headers as Headers | undefined)?.get?.(name);
  return Object.fromEntries(RATE_HEADERS.flatMap((name) => (get(name) ? [[name, get(name)!]] : [])));
}

function classify(error: unknown): Failure {
  if (error instanceof Groq.APIConnectionTimeoutError) return 'TIMEOUT';
  const status = (error as { status?: number }).status;
  if (status === 401 || status === 403) return 'AUTH';
  if (status === 429) return 'RATE_LIMIT';
  if (status !== undefined && status >= 500) return 'SERVER';
  if (status !== undefined) return 'UNSUPPORTED_REQUEST';
  return 'CONNECTION';
}

/** Sends exactly one request. Never retries and never falls back to another mode. */
export async function callVision(client: Groq, dataUrl: string): Promise<CallResult> {
  const started = performance.now();
  const latency = () => Math.round(performance.now() - started);
  const base = { extraction: null, errorMessage: null, usage: null, rawOutput: null };
  try {
    const { data, response } = await client.chat.completions.create(buildRequest(dataUrl)).withResponse();
    const latencyMs = latency();
    const choice = data.choices[0];
    const raw = choice?.message?.content ?? null;
    const result: CallResult = {
      ...base,
      failure: null,
      httpStatus: response.status,
      latencyMs,
      usage: data.usage ? { inputTokens: data.usage.prompt_tokens, outputTokens: data.usage.completion_tokens } : null,
      rateLimit: rateLimitHeaders(response.headers),
      rawOutput: raw?.slice(0, 4000) ?? null,
    };
    if (!raw || choice.finish_reason !== 'stop' || choice.message.tool_calls?.length) {
      return { ...result, failure: 'UNEXPECTED_OUTPUT', errorMessage: `finish_reason=${choice?.finish_reason}` };
    }
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return { ...result, failure: 'MALFORMED_JSON' };
    }
    const parsed = extractionSchema.safeParse(json);
    if (!parsed.success) {
      return { ...result, failure: 'INVALID_SCHEMA', errorMessage: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.code}`).join('; ') };
    }
    return { ...result, extraction: parsed.data };
  } catch (error) {
    const { status, headers, message } = error as { status?: number; headers?: unknown; message?: string };
    return {
      ...base,
      failure: classify(error),
      // Provider text only; it is bounded and cannot contain the key or headers.
      errorMessage: (message ?? 'unknown error').replace(/data:image\/[^\s"']+/g, '[image]').slice(0, 600),
      httpStatus: status ?? null,
      latencyMs: latency(),
      rateLimit: rateLimitHeaders(headers),
    };
  }
}
