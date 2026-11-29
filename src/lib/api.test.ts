import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// apiRequest reads EXPO_PUBLIC_API_URL at import time, so it is imported after
// stubbing. fetch is mocked: no request leaves the test process.

const fetchMock = vi.fn();

async function loadApi() {
  vi.resetModules();
  vi.stubEnv('EXPO_PUBLIC_API_URL', 'http://api.test');
  return import('@/lib/api');
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ success: true, data: { ok: true } }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('apiRequest bodies', () => {
  it('sends FormData untouched and lets the runtime set the multipart Content-Type', async () => {
    const { apiRequest } = await loadApi();
    const form = new FormData();
    form.append('image', 'bytes');

    await apiRequest('/ocr/sticker', { method: 'POST', body: form, accessToken: 'token-1' });

    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe('http://api.test/ocr/sticker');
    expect(init.body).toBe(form);
    const headers = init.headers as Headers;
    expect(headers.get('Content-Type')).toBeNull();
    expect(headers.get('Authorization')).toBe('Bearer token-1');
  });

  it('reports a real connection failure as NETWORK_ERROR', async () => {
    const { apiRequest } = await loadApi();
    for (const message of ['fetch failed: Unable to resolve host', 'Network request failed', 'Failed to fetch']) {
      fetchMock.mockRejectedValueOnce(new TypeError(message));
      await expect(apiRequest('/ocr/sticker', { method: 'POST' })).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    }
  });

  it('does not blame the connection when fetch throws before sending (e.g. an unsupported multipart part)', async () => {
    const { apiRequest } = await loadApi();
    // Exactly what expo/fetch throws for a React Native { uri, name, type } part.
    fetchMock.mockRejectedValueOnce(new Error('Unsupported FormDataPart implementation'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(apiRequest('/ocr/sticker', { method: 'POST', body: new FormData() })).rejects.toMatchObject({
      status: 0,
      code: 'REQUEST_NOT_SENT',
    });
    warn.mockRestore();
  });

  it('surfaces backend errors with their real status and code', async () => {
    const { apiRequest } = await loadApi();
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, error: { code: 'OCR_BUSY', message: 'busy' } }), { status: 503 }),
    );
    await expect(apiRequest('/ocr/sticker', { method: 'POST' })).rejects.toMatchObject({ status: 503, code: 'OCR_BUSY' });
  });

  it('still JSON-encodes ordinary bodies', async () => {
    const { apiRequest } = await loadApi();

    await apiRequest('/diagnosis', { method: 'POST', body: { brand: 'LG' } });

    const [, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(init.body).toBe('{"brand":"LG"}');
    expect((init.headers as Headers).get('Content-Type')).toBe('application/json');
  });
});
