import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { createOpenAiProvider } from '../../src/services/ai/providers/openai.js';
import type { ModelRequest } from '../../src/services/ai/types.js';

// Runs the REAL installed openai SDK against a stubbed HTTP transport
// (globalThis.fetch). No network, no real key, no live calls.

const originalFetch = globalThis.fetch;
const originalKey = env.OPENAI_API_KEY;
const originalModel = env.OPENAI_MODEL;
const fetchMock = vi.fn();

const provider = createOpenAiProvider();
const request: ModelRequest = {
  system: 'System instruction',
  items: [{ kind: 'user_text', text: 'What is wrong?' }],
  tools: provider.prepareTools([
    {
      name: 'search_error_codes',
      description: 'Lookup',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  ]),
  toolChoice: { mode: 'any' },
};

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const failure = (status: number) => () =>
  Promise.resolve(json(status, { error: { message: 'failed' } }, { 'x-should-retry': 'true', 'retry-after-ms': '1' }));
const ok = () =>
  Promise.resolve(
    json(200, {
      id: 'resp_1',
      status: 'completed',
      output: [{ type: 'function_call', call_id: 'call-1', name: 'search_error_codes', arguments: '{}' }],
    }),
  );

beforeAll(() => {
  // The SDK keeps the fetch it finds when the client is first built.
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = originalFetch;
});
beforeEach(() => {
  env.OPENAI_API_KEY = 'sk-test-dummy-openai-key';
  env.OPENAI_MODEL = 'test-model';
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  fetchMock.mockReset();
});
afterEach(() => {
  env.OPENAI_API_KEY = originalKey;
  env.OPENAI_MODEL = originalModel;
  vi.restoreAllMocks();
});

describe('OpenAI retry policy over a stubbed transport', () => {
  it.each([500, 503, 504])('retries a %i and then succeeds', async (status) => {
    fetchMock.mockImplementationOnce(failure(status)).mockImplementationOnce(ok);

    const response = await provider.generate(request);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]![0])).toBe('https://api.openai.com/v1/responses');
    expect(response.calls[0]?.name).toBe('search_error_codes');
  });

  it('gives up after 3 attempts', async () => {
    fetchMock.mockImplementation(failure(503));
    await expect(provider.generate(request)).rejects.toMatchObject({ code: 'AI_PROVIDER_UNAVAILABLE' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  }, 15_000);

  // The SDK would retry 408, 409, 429 and 502 on its own.
  it.each([408, 409, 429, 502])('does not retry a %i, whatever the headers ask', async (status) => {
    fetchMock.mockImplementation(failure(status));
    await expect(provider.generate(request)).rejects.toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not retry a connection error', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(provider.generate(request)).rejects.toMatchObject({ code: 'AI_PROVIDER_UNAVAILABLE' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['during a backoff', failure(503)],
    [
      'during an attempt',
      (_url: unknown, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    ],
  ])('maps the shared deadline expiring %s to AI_TIMEOUT', async (_label, transport) => {
    const originalTimeout = env.OPENAI_TIMEOUT_MS;
    env.OPENAI_TIMEOUT_MS = 300; // shorter than the 1 s first backoff
    try {
      fetchMock.mockImplementation(transport);
      const started = Date.now();
      await expect(provider.generate(request)).rejects.toMatchObject({ code: 'AI_TIMEOUT' });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(Date.now() - started).toBeLessThan(2_500);
    } finally {
      env.OPENAI_TIMEOUT_MS = originalTimeout;
    }
  });
});
