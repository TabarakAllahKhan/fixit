import { env } from '../config/env.js';
import type { SafetyCategory } from '../services/ai/safety.js';
import { normalizeHostname } from './trustedSource.js';

// Structured diagnostics for the AI layer. Only explicitly allowlisted fields
// are emitted, and every string is redacted before it reaches stdout/stderr.
// Conversation content, tool arguments, raw response bodies and credentials
// are never passed to these helpers.

const MAX_MESSAGE_LENGTH = 300;
const MAX_TOKEN_LENGTH = 120;

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 3)}...`;
}

function redactKnownSecrets(value: string): string {
  let result = value;

  // Exact configured values first. Empty/short placeholders are ignored so a
  // generic word like "test" cannot redact unrelated diagnostic text.
  const secrets = [env.GOOGLE_API_KEY, env.GROQ_API_KEY, env.OPENAI_API_KEY, env.DATABASE_URL].filter(
    (secret): secret is string => typeof secret === 'string' && secret.length >= 8,
  );
  for (const secret of secrets) {
    result = result.split(secret).join('[REDACTED]');
  }

  // OpenAI-style keys, including the partly masked form its errors quote.
  result = result.replace(/\bsk-[A-Za-z0-9_*-]{8,}/g, '[REDACTED]');

  // Credentials embedded in URLs, e.g. postgresql://user:password@host/db.
  result = result.replace(/([a-z][a-z\d+.-]*:\/\/)([^\s/@]+):([^\s/@]+)@/gi, '$1[REDACTED]@');

  // Common key/value secret assignments in provider error strings.
  result = result.replace(
    /\b(api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|authorization)\b\s*[:=]\s*(["']?)[^\s"',;}]+\2/gi,
    '$1=[REDACTED]',
  );

  return result;
}

function safeMessage(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  return truncate(redactKnownSecrets(value), MAX_MESSAGE_LENGTH);
}

function safeToken(value: unknown, fallback?: string): string | undefined {
  if (typeof value !== 'string' || value.trim() === '') return fallback;
  const token = value.trim();
  if (!/^[A-Za-z0-9_.:/@-]{1,120}$/.test(token)) return fallback;
  return truncate(redactKnownSecrets(token), MAX_TOKEN_LENGTH);
}

function classNameOf(error: unknown): string | undefined {
  if (error === null || (typeof error !== 'object' && typeof error !== 'function')) return undefined;
  const ctor = (error as { constructor?: { name?: unknown } }).constructor;
  return typeof ctor?.name === 'string' ? ctor.name : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : undefined;
}

/**
 * The provider's own error object. groq-sdk keeps the whole response body,
 * {"error":{"message","type","code"}}, in `error`, so those fields are at
 * error.error.error. A body without the inner object is read as it is.
 */
export function groqErrorDetail(error: unknown): Record<string, unknown> | undefined {
  const body = asRecord(asRecord(error)?.error);
  return asRecord(body?.error) ?? body;
}

function headerValue(headers: unknown, name: string): string | undefined {
  const record = asRecord(headers);
  if (!record) return undefined;
  const get = record.get;
  if (typeof get === 'function') {
    try {
      const value = get.call(headers, name);
      return typeof value === 'string' ? value : undefined;
    } catch {
      return undefined;
    }
  }
  const direct = record[name] ?? record[name.toLowerCase()] ?? record[name.toUpperCase()];
  return typeof direct === 'string' ? direct : undefined;
}

function emit(level: 'error' | 'warn' | 'info', event: string, fields: Record<string, unknown>): void {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    event,
    ...fields,
  });
  if (level === 'error') console.error(line);
  else if (level === 'info') console.info(line);
  else console.warn(line);
}

export type ProviderFailureDetails = {
  model: unknown;
  error: unknown;
  // 0-based orchestration loop index (round 0 = initial tool choice). Omitted
  // for callers outside the diagnosis orchestrator.
  round?: number;
  // The effective tool_choice actually sent with the request.
  toolChoice?: unknown;
};

// How long one provider request ran against its time limit.
export type RequestTiming = {
  elapsedMs: number;
  timeoutMs: number;
  // True only when our own timer ended the request.
  timedOut: boolean;
};

function safeToolChoice(value: unknown): string | undefined {
  if (typeof value === 'string') return safeToken(value);
  const choice = asRecord(value);
  if (!choice) return undefined;
  const mode = choice.mode;
  if (mode === 'any') return 'any';
  if (mode === 'specific') {
    return `function:${typeof choice.name === 'string' ? (safeToken(choice.name) ?? 'unknown') : 'unknown'}`;
  }
  const name = asRecord(choice.function)?.name;
  return typeof name === 'string' ? `function:${safeToken(name) ?? 'unknown'}` : undefined;
}

// Provider error codes are fixed identifiers such as "json_validate_failed".
// Letters and underscores only, so a value or message can never pass as one.
const PROVIDER_CODE = /^[a-z][a-z_]{0,63}$/;

export function logGroqProviderFailure({
  model,
  error,
  round,
  toolChoice,
  elapsedMs,
  timeoutMs,
  timedOut,
  omitProviderText = true,
}: ProviderFailureDetails & RequestTiming & { omitProviderText?: boolean }): void {
  const record = asRecord(error);
  const body = asRecord(record?.error);
  const detail = groqErrorDetail(error);
  const status = record?.status;
  const rawMessage = error instanceof Error ? error.message : record?.message;
  // Groq returns the rejected completion in `failed_generation` on tool-use
  // failures. It may echo user text, so it goes through the same redaction and
  // truncation as provider messages before it is ever emitted.
  const rawFailedGeneration =
    body?.failed_generation ??
    body?.failedGeneration ??
    record?.failed_generation ??
    record?.failedGeneration;
  const headerRequestId =
    headerValue(record?.headers, 'x-request-id') ?? headerValue(record?.headers, 'x-groq-request-id');
  // With provider text omitted, nothing is taken from the response body but
  // fixed identifiers.
  const rawRequestId = omitProviderText
    ? headerRequestId
    : (headerRequestId ?? body?.request_id ?? body?.requestId ?? record?.request_id ?? record?.requestId);
  const identifier = (value: unknown): string | undefined => {
    if (!omitProviderText) return safeToken(value);
    return typeof value === 'string' && PROVIDER_CODE.test(value) ? value : undefined;
  };

  emit('error', 'groq.provider_failure', {
    model: safeToken(model, 'unknown'),
    errorClass: safeToken(classNameOf(error), 'unknown'),
    errorName: safeToken(record?.name),
    status: typeof status === 'number' && Number.isFinite(status) ? status : undefined,
    round: typeof round === 'number' && Number.isFinite(round) ? round : undefined,
    toolChoice: safeToolChoice(toolChoice),
    providerErrorType: identifier(detail?.type ?? record?.type),
    providerErrorCode: identifier(detail?.code ?? record?.code),
    providerErrorMessage: omitProviderText ? undefined : safeMessage(rawMessage),
    providerFailedGeneration: omitProviderText ? undefined : safeMessage(rawFailedGeneration),
    providerRequestId: safeToken(rawRequestId),
    elapsedMs,
    timeoutMs,
    timedOut,
  });
}

/**
 * For callers whose provider error bodies may quote private input: HTTP status
 * and error code only. Nothing else from the error is read into the line.
 */
export function logGroqProviderStatus(error: unknown): void {
  const record = asRecord(error);
  const status = record?.status;
  if (typeof status !== 'number' || !Number.isFinite(status)) return;
  // The SDK keeps the whole response body, {"error":{"code"}}, in `error`.
  const body = asRecord(record?.error);
  const code = asRecord(body?.error)?.code ?? body?.code;
  emit('error', 'groq.provider_status', {
    status,
    providerErrorCode: typeof code === 'string' && PROVIDER_CODE.test(code) ? code : undefined,
  });
}

// Response headers that carry each diagnosis provider's request id.
const REQUEST_ID_HEADERS = {
  gemini: ['x-request-id', 'x-goog-request-id'],
  openai: ['x-request-id'],
} as const;

// Diagnosis provider failures, logged as `<provider>.provider_failure` with the
// same allowlist/redaction rules as the legacy Groq logger. No conversation
// content, tool arguments, response bodies or credentials are emitted.
export function logAiProviderFailure(
  provider: keyof typeof REQUEST_ID_HEADERS,
  { model, error, round, toolChoice }: ProviderFailureDetails,
): void {
  const record = asRecord(error);
  const body = asRecord(record?.error);
  const status = record?.status ?? (typeof record?.code === 'number' ? record.code : undefined);
  const rawMessage = error instanceof Error ? error.message : record?.message;
  const rawRequestId =
    REQUEST_ID_HEADERS[provider].map((name) => headerValue(record?.headers, name)).find((id) => id !== undefined) ??
    body?.request_id ??
    body?.requestId ??
    record?.request_id ??
    record?.requestId;

  emit('error', `${provider}.provider_failure`, {
    model: safeToken(model, 'unknown'),
    errorClass: safeToken(classNameOf(error), 'unknown'),
    errorName: safeToken(record?.name),
    status: typeof status === 'number' && Number.isFinite(status) ? status : undefined,
    round: typeof round === 'number' && Number.isFinite(round) ? round : undefined,
    toolChoice: safeToolChoice(toolChoice),
    providerErrorCode: safeToken(body?.code ?? record?.code),
    providerErrorMessage: safeMessage(rawMessage),
    providerRequestId: safeToken(rawRequestId),
  });
}

export type ToolFailureDetails = {
  reason: string;
  round: number;
  toolName?: unknown;
  finishReason?: unknown;
  toolCallCount?: number;
  totalToolCalls?: number;
  zodIssuePaths?: readonly (readonly (string | number)[])[];
};

export function logAiToolFailure(details: ToolFailureDetails): void {
  emit('error', 'ai.tool_failure', {
    reason: safeMessage(details.reason) ?? 'tool call failed',
    round: Number.isFinite(details.round) ? details.round : undefined,
    toolName: safeToken(details.toolName, 'unknown'),
    finishReason: safeToken(details.finishReason),
    toolCallCount:
      typeof details.toolCallCount === 'number' && Number.isFinite(details.toolCallCount)
        ? details.toolCallCount
        : undefined,
    totalToolCalls:
      typeof details.totalToolCalls === 'number' && Number.isFinite(details.totalToolCalls)
        ? details.totalToolCalls
        : undefined,
    zodIssuePaths: details.zodIssuePaths?.map((path) => path.map((segment) => String(segment))),
  });
}

// Which model-side text made the backend replace a turn with a safety response.
// Both values are fixed identifiers: the text itself is never passed here.
export type SafetyBlockDetails = {
  field:
    | 'reply'
    | 'followUpQuestion'
    | 'diagnosticFacts'
    | 'repairSteps'
    | 'troubleshootingSteps'
    | 'partsNote'
    | 'partsCandidateReason'
    | 'component'
    | 'partsComponent'
    | 'partsCandidateName';
  category: SafetyCategory;
};

export function logAiSafetyBlock({ field, category }: SafetyBlockDetails): void {
  emit('warn', 'ai.safety_block', { field, category });
}

const MAX_LOGGED_HOSTS = 50;

export type PartsFallback = 'not_needed' | 'succeeded' | 'failed' | 'skipped_rate_limit';

export type PartsSearchDiagnostics = RequestTiming & {
  // Browser tool calls Groq reported (search and page opening). Zero means no
  // search ran.
  toolsExecuted: number;
  // Result entries dropped for lacking a usable title or URL.
  parseFailures: number;
  // Provider results that parsed, before any filtering.
  rawResults: number;
  // Distinct pages with a valid HTTPS URL.
  urlSurvivors: number;
  // Pages that named the component or carried the exact part number.
  relevanceSurvivors: number;
  // True when PARTS_MAX_RESULTS left a matching page out.
  capped: boolean;
  countryRequested: boolean;
  // What became of the second search, without the model number. When it ran,
  // the time and counts cover both searches.
  fallback: PartsFallback;
  // Present only when a country was asked for: local listings titled for the part,
  // after the last search. Fewer than 3 after the first search runs the fallback.
  localPartListings?: number;
  // Why each page was or was not shown, by host.
  keptHosts: readonly string[];
  // Matching pages with a hint of a seller in the requested country.
  localSignalHosts: readonly string[];
  excludedByLimitHosts: readonly string[];
  otherUnitRejectedHosts: readonly string[];
  // Raw result URLs, host part only. Anything that is not a valid hostname is
  // counted, never printed.
  urlRejectedUrls: readonly string[];
  relevanceRejectedHosts: readonly string[];
};

function hostOf(url: string): string | undefined {
  try {
    return normalizeHostname(new URL(url).hostname) ?? undefined;
  } catch {
    return undefined;
  }
}

function hostSummary(hosts: readonly (string | undefined)[]): {
  count: number;
  hosts: { host: string; count: number }[];
  unparsed: number;
} {
  const counts = new Map<string, number>();
  let unparsed = 0;
  for (const host of hosts) {
    if (host === undefined) unparsed += 1;
    else counts.set(host, (counts.get(host) ?? 0) + 1);
  }
  return {
    count: hosts.length,
    // Most frequent first, so a cut at the limit drops the rarest hosts.
    hosts: [...counts]
      .sort(([, a], [, b]) => b - a)
      .slice(0, MAX_LOGGED_HOSTS)
      .map(([host, count]) => ({ host: safeToken(host, 'invalid') as string, count })),
    unparsed,
  };
}

export type PartsLookupAttempt = {
  attempt: 'primary' | 'fallback';
  elapsedMs: number;
} & (
  | {
      outcome: 'ok';
      toolCount: number;
      // Provider results that parsed, before any filtering.
      resultCount: number;
      // Tokens left in Groq's per-minute limit, when the response says so.
      remainingTokens?: number;
    }
  // A fixed error code of ours, never the provider's wording.
  | { outcome: 'failed'; errorCategory: string }
);

// One line per provider search, so a failed search is told apart from an empty
// one.
export function logPartsLookupAttempt(details: PartsLookupAttempt): void {
  emit('info', 'parts.lookup_attempt', {
    attempt: details.attempt,
    outcome: details.outcome,
    elapsedMs: details.elapsedMs,
    ...(details.outcome === 'failed'
      ? { errorCategory: safeToken(details.errorCategory, 'UNKNOWN') }
      : {
          toolCount: details.toolCount,
          resultCount: details.resultCount,
          ...(details.remainingTokens !== undefined ? { remainingTokens: details.remainingTokens } : {}),
        }),
  });
}

// One line per parts lookup. It carries counts and bare hostnames, never the
// brand, model, part number, URL path or query string, page text or any
// conversation content.
export function logPartsSearch(details: PartsSearchDiagnostics): void {
  const hosts = (names: readonly string[]) => hostSummary(names.map((name) => normalizeHostname(name) ?? undefined));
  emit('info', 'parts.search', {
    elapsedMs: details.elapsedMs,
    timeoutMs: details.timeoutMs,
    timedOut: details.timedOut,
    toolsExecuted: details.toolsExecuted,
    parseFailures: details.parseFailures,
    rawResults: details.rawResults,
    urlSurvivors: details.urlSurvivors,
    relevanceSurvivors: details.relevanceSurvivors,
    capped: details.capped,
    urlRejected: hostSummary(details.urlRejectedUrls.map(hostOf)),
    countryRequested: details.countryRequested,
    fallback: details.fallback,
    ...(details.localPartListings !== undefined ? { localPartListings: details.localPartListings } : {}),
    kept: hosts(details.keptHosts),
    localSignal: hosts(details.localSignalHosts),
    excludedByLimit: hosts(details.excludedByLimitHosts),
    relevanceRejected: hosts(details.relevanceRejectedHosts),
    otherUnitRejected: hosts(details.otherUnitRejectedHosts),
  });
}
