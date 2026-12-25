// The fallback search and Groq's per-minute token limit. The real parts and Groq
// services run; only the SDK is mocked.
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { env } from '../../src/config/env.js';

const { createMock } = vi.hoisted(() => ({ createMock: vi.fn() }));
vi.mock('groq-sdk', () => ({
  default: class {
    chat = { completions: { create: createMock } };
  },
}));

const { searchReplacementParts } = await import('../../src/services/parts.service.js');
const { APIError } = await vi.importActual<typeof import('groq-sdk')>('groq-sdk');

const query = {
  brand: 'Samsung',
  modelNumber: 'WA13CK5441BYRT',
  modelSource: 'APPLIANCE' as const,
  component: 'drain hose',
  partNumber: 'DC97-17999A',
  country: 'PK',
};

const completion = {
  choices: [
    {
      message: {
        content: 'MODEL-REPLY-MARKER',
        executed_tools: [
          {
            type: 'browser_search',
            arguments: JSON.stringify({ query: 'ARGUMENT-MARKER' }),
            search_results: {
              results: [{ url: 'https://shop.example/p/1', title: 'Washer drain hose', content: 'PAGE-TEXT-MARKER' }],
            },
          },
        ],
      },
    },
  ],
};

// What the SDK returns: a promise that can also give the raw response.
function answer(remainingTokens?: string) {
  const headers = new Headers(remainingTokens === undefined ? {} : { 'x-ratelimit-remaining-tokens': remainingTokens });
  return Object.assign(Promise.resolve(completion), { asResponse: async () => new Response(null, { headers }) });
}

const rateLimited = () =>
  APIError.generate(429, { error: { message: 'PROVIDER-TEXT-MARKER', type: 'tokens' } }, undefined, new Headers());

const originalProvider = env.PARTS_PROVIDER;
let info: MockInstance<typeof console.info>;
let lines: string[] = [];

const events = (name: string) =>
  info.mock.calls
    .map(([line]) => JSON.parse(String(line)) as Record<string, unknown>)
    .filter((entry) => entry.event === name);

beforeEach(() => {
  env.PARTS_PROVIDER = 'groq_browser';
  createMock.mockReset();
  lines = [];
  for (const method of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(' '));
    });
  }
  info = vi.spyOn(console, 'info').mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  });
});

afterEach(() => {
  env.PARTS_PROVIDER = originalProvider;
  vi.restoreAllMocks();
});

describe('fallback search and the token limit', () => {
  it.each(['0', '899'])('is not sent with %s tokens left, and keeps the first listings', async (left) => {
    createMock.mockReturnValueOnce(answer(left));

    const result = await searchReplacementParts(query);

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(result.candidates).toHaveLength(1);
    expect(events('parts.search')[0]).toMatchObject({ fallback: 'skipped_rate_limit' });
    expect(events('parts.lookup_attempt')).toEqual([
      expect.objectContaining({ attempt: 'primary', outcome: 'ok', remainingTokens: Number(left) }),
    ]);
  });

  it.each([['900'], ['6000'], [''], ['soon'], [undefined]])('is sent when the header is %s', async (left) => {
    createMock.mockReturnValueOnce(answer(left)).mockReturnValueOnce(answer(left));

    await searchReplacementParts(query);

    expect(createMock).toHaveBeenCalledTimes(2);
    expect(events('parts.search')[0]).toMatchObject({ fallback: 'succeeded' });
  });

  it('keeps the first listings when the fallback gets a 429, without a retry', async () => {
    createMock.mockReturnValueOnce(answer('6000')).mockRejectedValueOnce(rateLimited());

    const result = await searchReplacementParts(query);

    expect(createMock).toHaveBeenCalledTimes(2);
    expect(result.candidates).toHaveLength(1);
    expect(events('parts.search')[0]).toMatchObject({ fallback: 'failed' });
    expect(events('parts.lookup_attempt')[1]).toMatchObject({
      attempt: 'fallback',
      outcome: 'failed',
      errorCategory: 'AI_RATE_LIMITED',
    });
  });

  it('throws when the first search itself is rate limited', async () => {
    createMock.mockRejectedValueOnce(rateLimited());

    await expect(searchReplacementParts(query)).rejects.toMatchObject({ code: 'AI_RATE_LIMITED' });
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it('logs no query, page text, provider text or model and part numbers', async () => {
    createMock.mockReturnValueOnce(answer('6000')).mockRejectedValueOnce(rateLimited());

    await searchReplacementParts(query);

    expect(lines.join('\n')).not.toMatch(/MARKER|WA13|DC97/);
  });
});
