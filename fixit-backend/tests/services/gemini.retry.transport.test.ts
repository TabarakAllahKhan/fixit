import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { createGeminiProvider } from '../../src/services/ai/providers/gemini.js';
import type { ModelRequest } from '../../src/services/ai/types.js';

// Exercises the REAL installed @google/genai retry engine against a stubbed
// HTTP transport (globalThis.fetch). No network, no API key, no live calls.

const originalApiKey = env.GOOGLE_API_KEY;
const originalFetch = globalThis.fetch;

const provider = createGeminiProvider();
const request: ModelRequest = {
  system: 'System instruction',
  items: [{ kind: 'user_text', text: 'What is wrong?' }],
  tools: provider.prepareTools([{ name: 'search_error_codes', description: 'Lookup', parameters: { type: 'object' } }]),
  toolChoice: { mode: 'any' },
};

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const okBody = {
  id: 'interaction-1',
  status: 'completed',
  steps: [{ type: 'function_call', id: 'call-1', name: 'search_error_codes', arguments: { codes: ['FE'] } }],
};
const unavailable = { error: { code: 503, status: 'UNAVAILABLE', message: 'high demand' } };

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  env.GOOGLE_API_KEY = 'test-key';
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  fetchMock = vi.fn();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  env.GOOGLE_API_KEY = originalApiKey;
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe('SDK retry policy over a stubbed transport', () => {
  it('retries a 503 and then succeeds', async () => {
    fetchMock.mockResolvedValueOnce(json(503, unavailable)).mockResolvedValueOnce(json(200, okBody));

    const response = await provider.generate(request);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(response.calls[0]?.name).toBe('search_error_codes');
  });

  it('gives up after 3 attempts and maps to AI_PROVIDER_UNAVAILABLE', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json(503, unavailable)));

    await expect(provider.generate(request)).rejects.toMatchObject({ code: 'AI_PROVIDER_UNAVAILABLE' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  }, 15_000);

  it('stops retrying and maps to AI_TIMEOUT when the shared deadline expires', async () => {
    const originalTimeout = env.GEMINI_TIMEOUT_MS;
    env.GEMINI_TIMEOUT_MS = 300; // short deadline, shorter than the 1 s first backoff
    try {
      fetchMock.mockImplementation((input: Request) => {
        // The SDK passes a Request whose signal carries the shared deadline.
        const signal = input.signal;
        if (signal?.aborted) return Promise.reject(signal.reason ?? new DOMException('aborted', 'AbortError'));
        return Promise.resolve(json(503, unavailable));
      });

      const started = Date.now();
      await expect(provider.generate(request)).rejects.toMatchObject({ code: 'AI_TIMEOUT' });

      // Never reaches the 3rd attempt, and finishes well before the full 1 s + 2 s backoff.
      expect(fetchMock.mock.calls.length).toBeLessThan(3);
      expect(Date.now() - started).toBeLessThan(2_500);
    } finally {
      env.GEMINI_TIMEOUT_MS = originalTimeout;
    }
  });

  it('does not retry a 429', async () => {
    fetchMock.mockResolvedValue(json(429, { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'quota' } }));

    await expect(provider.generate(request)).rejects.toMatchObject({ code: 'AI_RATE_LIMITED' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});



