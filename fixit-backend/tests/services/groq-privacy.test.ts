import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';

// The real parts and research calls, the real Groq service and the real logger.
// Only the SDK is mocked, so these cover what actually reaches the console.
const { createMock } = vi.hoisted(() => ({ createMock: vi.fn() }));

vi.mock('groq-sdk', () => ({
  default: class {
    chat = { completions: { create: createMock } };
  },
}));

const { searchReplacementParts } = await import('../../src/services/parts.service.js');
const { researchApplianceIssue } = await import('../../src/services/research.service.js');
const { APIConnectionError, APIError, APIUserAbortError } =
  await vi.importActual<typeof import('groq-sdk')>('groq-sdk');

const BRAND = 'Zyqorbrand';
const MODEL = 'ZQX-9981K';
const PART = 'PRT-55012Z';
const ERROR_CODE = 'E47';
const URL_TEXT = 'https://leak.example/manuals/zqx?token=abc';
const PAGE_TEXT = 'Replace the purple flux impeller';
const QUOTED = `${BRAND} ${MODEL} ${PART} error ${ERROR_CODE} ${URL_TEXT} ${PAGE_TEXT}`;
const PRIVATE = /Zyqorbrand|ZQX-9981K|PRT-55012Z|E47|leak\.example|token=abc|purple flux/i;

const callers = [
  [
    'parts',
    () => env.PARTS_TIMEOUT_MS,
    () =>
      searchReplacementParts({
        brand: BRAND,
        modelNumber: MODEL,
        modelSource: 'APPLIANCE',
        component: 'impeller',
        partNumber: PART,
      }),
  ],
  [
    'research',
    () => env.RESEARCH_TIMEOUT_MS,
    () => researchApplianceIssue({ brand: BRAND, modelNumber: MODEL, errorCode: ERROR_CODE, symptom: PAGE_TEXT }),
  ],
] as const;

const original = { PARTS_PROVIDER: env.PARTS_PROVIDER, RESEARCH_PROVIDER: env.RESEARCH_PROVIDER };
let lines: string[] = [];

beforeEach(() => {
  env.PARTS_PROVIDER = 'groq_browser';
  env.RESEARCH_PROVIDER = 'groq_browser';
  lines = [];
  createMock.mockReset();
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(' '));
    });
  }
});

afterEach(() => {
  Object.assign(env, original);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe.each(callers)('Groq %s failure logs', (_name, timeoutOf, call) => {
  // Parts throws; research answers UNAVAILABLE. Either way only the log matters.
  async function failureLine(): Promise<Record<string, unknown>> {
    await call().catch(() => undefined);
    expect(JSON.stringify(createMock.mock.calls[0]?.[0])).toContain(MODEL);
    expect(lines.join('\n')).not.toMatch(PRIVATE);
    // Parts also writes its own attempt line. The check above covers it too.
    expect(lines.filter((line) => !line.includes('"parts.lookup_attempt"'))).toHaveLength(1);
    return JSON.parse(lines[0] as string) as Record<string, unknown>;
  }

  it.each([400, 429, 500])('keeps only safe fields of an HTTP %i', async (status) => {
    createMock.mockRejectedValueOnce(
      APIError.generate(
        status,
        {
          error: { message: QUOTED, type: MODEL, code: PART },
          failed_generation: QUOTED,
          request_id: MODEL,
        },
        undefined,
        new Headers({ 'x-request-id': 'req_01abc' }),
      ),
    );

    const line = await failureLine();

    expect(line).toMatchObject({
      event: 'groq.provider_failure',
      status,
      errorClass: expect.stringMatching(/Error$/),
      providerRequestId: 'req_01abc',
      elapsedMs: expect.any(Number),
      timeoutMs: timeoutOf(),
      timedOut: false,
    });
    expect(line).not.toHaveProperty('providerErrorMessage');
    expect(line).not.toHaveProperty('providerFailedGeneration');
  });

  it('keeps no text from a connection error', async () => {
    createMock.mockRejectedValueOnce(new APIConnectionError({ message: QUOTED }));

    await expect(failureLine()).resolves.toMatchObject({ errorClass: 'APIConnectionError', timedOut: false });
  });

  it('reports a timeout with its timing', async () => {
    createMock.mockImplementation(
      (_params: unknown, options: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(new APIUserAbortError()));
        }),
    );
    vi.useFakeTimers();
    const line = failureLine();
    await vi.advanceTimersByTimeAsync(timeoutOf());

    await expect(line).resolves.toMatchObject({
      errorClass: 'GroqTimeoutError',
      timedOut: true,
      timeoutMs: timeoutOf(),
    });
  });
});
