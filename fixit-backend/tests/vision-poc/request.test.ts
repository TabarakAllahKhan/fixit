// The real SDK with an injected fetch: no network, no real key.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIVE_FIXTURES, MODEL_ID } from './lib/config.js';
import { decideNext, loadState, saveState, withLock, type State } from './lib/cooldown.js';
import { buildRecord, loadInventory } from './lib/report.js';
import { callVision, createClient, RESPONSE_JSON_SCHEMA } from './lib/request.js';

const content = {
  brand: 'Dawlance',
  brandEvidence: 'Dawlance',
  brandLegibility: 'clear',
  modelNumber: 'Sprinter Inverter 30',
  modelEvidence: 'MODEL Sprinter Inverter 30',
  modelLegibility: 'clear',
  modelAlternatives: [],
};

const completion = (message: string, finishReason = 'stop') => ({
  id: 'x',
  object: 'chat.completion',
  created: 0,
  model: MODEL_ID,
  choices: [{ index: 0, finish_reason: finishReason, message: { role: 'assistant', content: message } }],
  usage: { prompt_tokens: 2500, completion_tokens: 100, total_tokens: 2600 },
});

function mockClient(status: number, body: unknown) {
  const sent: { url: string; body: any }[] = [];
  const client = createClient('test-dummy-key', async (url, init) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', 'x-ratelimit-remaining-tokens': '5000' },
    });
  });
  return { client, sent };
}

describe('request', () => {
  it('sends one strict, non-streaming request with one image and no tools', async () => {
    const { client, sent } = mockClient(200, completion(JSON.stringify(content)));
    const result = await callVision(client, 'data:image/jpeg;base64,AAAA');
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(sent[0].body).toMatchObject({
      model: 'qwen/qwen3.8-27b',
      temperature: 0,
      top_p: 1,
      stream: false,
      reasoning_effort: 'none',
      response_format: { type: 'json_schema', json_schema: { strict: true } },
    });
    expect(sent[0].body.tools).toBeUndefined();
    expect(sent[0].body.messages[0].content.filter((p: { type: string }) => p.type === 'image_url')).toHaveLength(1);
    expect(RESPONSE_JSON_SCHEMA.required).toEqual(Object.keys(RESPONSE_JSON_SCHEMA.properties));
    expect(RESPONSE_JSON_SCHEMA.additionalProperties).toBe(false);
    expect(result).toMatchObject({ failure: null, httpStatus: 200, usage: { inputTokens: 2500, outputTokens: 100 } });
    expect(result.rateLimit['x-ratelimit-remaining-tokens']).toBe('5000');
  });

  it.each([
    [400, 'UNSUPPORTED_REQUEST'],
    [401, 'AUTH'],
    [429, 'RATE_LIMIT'],
    [500, 'SERVER'],
  ])('makes exactly one attempt on HTTP %i', async (status, failure) => {
    const { client, sent } = mockClient(status, { error: { message: 'json_schema response format is not supported' } });
    const result = await callVision(client, 'data:image/jpeg;base64,AAAA');
    expect(sent).toHaveLength(1);
    expect(result).toMatchObject({ failure, httpStatus: status, extraction: null });
  });

  it.each([
    ['not json', 'stop', 'MALFORMED_JSON'],
    [JSON.stringify({ ...content, extra: 1 }), 'stop', 'INVALID_SCHEMA'],
    [JSON.stringify(content), 'length', 'UNEXPECTED_OUTPUT'],
  ])('stops on unusable output (%#)', async (message, finishReason, failure) => {
    const { client } = mockClient(200, completion(message, finishReason));
    expect((await callVision(client, 'data:image/jpeg;base64,AAAA')).failure).toBe(failure);
  });

  it('builds a record without the image or key', async () => {
    const { client } = mockClient(200, completion(JSON.stringify(content)));
    const call = await callVision(client, 'data:image/jpeg;base64,SECRETIMAGE');
    const fixture = (await loadInventory()).find((f) => f.file === LIVE_FIXTURES[0])!;
    const image = { dataUrl: 'data:image/jpeg;base64,SECRETIMAGE', originalSha256: 'a', preparedSha256: 'b', width: 1, height: 1, bytes: 1 };
    const record = buildRecord(fixture, image, call);
    expect(record.modelNumber?.outcome).toBe('CORRECT');
    expect(record.brand?.outcome).toBe('CORRECT');
    expect(record.estimatedCostUsd).toBeCloseTo(0.0024, 6);
    expect(JSON.stringify(record)).not.toMatch(/SECRETIMAGE|test-dummy-key/);
  });
});

describe('budget, cooldown and lock', () => {
  const entry = (overrides: Partial<State['requests'][number]> = {}) => ({
    fixture: LIVE_FIXTURES[0] as string,
    startedAt: 0,
    completedAt: 1_000,
    status: 'SUCCEEDED' as const,
    remainingTokens: 5_000,
    ...overrides,
  });

  it('allows the first fixture, then the second after 120 s', () => {
    expect(decideNext({ requests: [] }, 0)).toEqual({ action: 'SEND', fixture: LIVE_FIXTURES[0], waitMs: 0 });
    expect(decideNext({ requests: [entry()] }, 11_000)).toEqual({ action: 'SEND', fixture: LIVE_FIXTURES[1], waitMs: 110_000 });
    expect(decideNext({ requests: [entry()] }, 121_000)).toMatchObject({ waitMs: 0 });
  });

  it('refuses after a failure, a crash, low tokens, a repeat or the full budget', () => {
    for (const requests of [
      [entry({ status: 'FAILED' })],
      [entry({ status: 'STARTED', completedAt: null })],
      [entry({ remainingTokens: 100 })],
      [entry({ fixture: LIVE_FIXTURES[1] })],
      LIVE_FIXTURES.map((fixture) => entry({ fixture })),
    ]) {
      expect(decideNext({ requests }, 10_000_000).action).toBe('REFUSE');
    }
  });

  it('persists state, refuses a corrupt file and blocks a concurrent run', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vision-poc-'));
    try {
      expect(await loadState(dir)).toEqual({ requests: [] });
      await saveState(dir, { requests: [entry()] });
      expect((await loadState(dir)).requests).toHaveLength(1);
      await writeFile(join(dir, 'state.json'), '{', 'utf8');
      await expect(loadState(dir)).rejects.toThrow();
      await withLock(dir, async () => {
        await expect(withLock(dir, async () => 1)).rejects.toThrow('Another run');
      });
      expect(await withLock(dir, async () => 2)).toBe(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
