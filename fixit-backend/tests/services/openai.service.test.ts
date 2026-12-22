// The OpenAI adapter with the SDK's `responses.create` mocked. No network and no
// real key.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { createOpenAiProvider } from '../../src/services/ai/providers/openai.js';
import { diagnosisToolSpecs } from '../../src/services/ai/tool-definitions.js';
import { SchemaIncompatibleError } from '../../src/services/ai/tools/schema.js';
import type { JsonSchema, ModelRequest } from '../../src/services/ai/types.js';
import { ForcedToolNotCalledError } from '../../src/utils/aiErrors.js';
import { APIConnectionError, APIConnectionTimeoutError, APIError } from 'openai';

const { createMock, constructed } = vi.hoisted(() => ({ createMock: vi.fn(), constructed: [] as unknown[] }));

vi.mock('openai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('openai')>();
  class OpenAIMock {
    responses = { create: createMock };
    constructor(options: unknown) {
      constructed.push(options);
    }
  }
  return { ...actual, default: OpenAIMock };
});

const originalKey = env.OPENAI_API_KEY;
const originalModel = env.OPENAI_MODEL;
const provider = createOpenAiProvider();

const spec = (parameters: JsonSchema) => ({ name: 'probe', description: 'Probe', parameters });
const object = (properties: JsonSchema, required: string[] = []): JsonSchema => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});

function request(overrides: Partial<ModelRequest> = {}): ModelRequest {
  return {
    system: 'System instruction',
    items: [{ kind: 'user_text', text: 'It will not drain.' }],
    tools: provider.prepareTools(diagnosisToolSpecs),
    toolChoice: { mode: 'any' },
    ...overrides,
  };
}

const functionCall = (name: string, args: unknown, callId = 'call-1') => ({
  type: 'function_call',
  id: 'fc_1',
  call_id: callId,
  name,
  arguments: typeof args === 'string' ? args : JSON.stringify(args),
});
const respond = (output: unknown[], extra: Record<string, unknown> = {}) =>
  createMock.mockResolvedValue({ status: 'completed', output, ...extra });
const apiError = (status: number, code?: string) =>
  APIError.generate(status, { error: { message: `failure ${status}`, code } }, undefined, new Headers());

let errorLog: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  env.OPENAI_API_KEY = 'sk-test-dummy-openai-key';
  env.OPENAI_MODEL = 'test-model';
  createMock.mockReset();
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  env.OPENAI_API_KEY = originalKey;
  env.OPENAI_MODEL = originalModel;
  vi.restoreAllMocks();
});

describe('strict tool schemas', () => {
  it('converts the diagnosis tools', () => {
    expect(provider.prepareTools(diagnosisToolSpecs).provider).toBe('openai');
    respond([functionCall('search_error_codes', { codes: null })]);
    return provider.generate(request()).then(() => {
      expect(createMock.mock.calls[0]![0].tools).toMatchSnapshot();
    });
  });

  it('requires every property, on every object', async () => {
    respond([functionCall('search_error_codes', {})]);
    await provider.generate(request());

    const visit = (schema: Record<string, unknown>) => {
      if (schema.type === 'object') {
        expect(schema.additionalProperties).toBe(false);
        expect(schema.required).toEqual(Object.keys(schema.properties as object));
      }
      for (const child of Object.values((schema.properties ?? {}) as object)) visit(child);
      if (schema.items) visit(schema.items as Record<string, unknown>);
      for (const branch of (schema.anyOf ?? []) as Record<string, unknown>[]) visit(branch);
    };
    for (const tool of createMock.mock.calls[0]![0].tools) {
      expect(tool.strict).toBe(true);
      visit(tool.parameters);
    }
  });

  it.each<[string, JsonSchema]>([
    ['an unknown keyword', object({ a: { type: 'string', pattern: 'x' } })],
    ['a type list', object({ a: { type: ['string', 'null'] } })],
    ['open additionalProperties', object({ a: { type: 'object', additionalProperties: {} } })],
    ['an object left open', object({ a: { type: 'object', properties: {} } })],
    ['a general union', object({ a: { anyOf: [{ type: 'string' }, { type: 'number' }] } })],
    ['a constrained null branch', object({ a: { anyOf: [{ type: 'string' }, { type: 'null', enum: [null] }] } })],
    ['a root union', { anyOf: [object({}), { type: 'null' }] }],
    ['a non-object root', { type: 'string' }],
  ])('rejects %s', (_label, parameters) => {
    expect(() => provider.prepareTools([spec(parameters)])).toThrow(SchemaIncompatibleError);
  });
});

describe('null clean-up', () => {
  const nested = object(
    {
      required: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      alreadyNullable: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      optional: { type: 'string' },
      list: { type: 'array', items: object({ note: { type: 'string' }, id: { type: 'string' } }, ['id']) },
    },
    ['required', 'list'],
  );

  it('removes null only where the strict rewrite introduced it', async () => {
    respond([
      functionCall('probe', {
        required: null,
        alreadyNullable: null,
        optional: null,
        list: [
          { id: null, note: null },
          { id: 'b', note: 'kept' },
        ],
        unknown: null,
      }),
    ]);

    const response = await provider.generate(request({ tools: provider.prepareTools([spec(nested)]) }));

    expect(response.calls[0]!.arguments).toEqual({
      required: null,
      alreadyNullable: null,
      list: [{ id: null }, { id: 'b', note: 'kept' }],
      unknown: null,
    });
  });

  it.each(['not json', '[null]', 'null'])('passes %s through for the executor to reject', async (raw) => {
    respond([functionCall('probe', raw)]);
    const response = await provider.generate(request({ tools: provider.prepareTools([spec(nested)]) }));
    expect(response.calls[0]!.arguments).toBe(raw);
  });
});

describe('request and response mapping', () => {
  it('sends a stateless request with one tool call allowed', async () => {
    respond([functionCall('search_error_codes', {})]);
    await provider.generate(request());

    const [body, options] = createMock.mock.calls[0]!;
    expect(body).toMatchObject({
      model: 'test-model',
      instructions: 'System instruction',
      input: [{ role: 'user', content: 'It will not drain.' }],
      tool_choice: 'required',
      parallel_tool_calls: false,
      store: false,
      max_output_tokens: env.OPENAI_MAX_OUTPUT_TOKENS,
    });
    expect(body).not.toHaveProperty('include');
    expect(options.maxRetries).toBe(0);
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(constructed[0]).toMatchObject({
      baseURL: 'https://api.openai.com/v1',
      organization: null,
      project: null,
      logLevel: 'off',
    });
  });

  it('forces a named tool', async () => {
    respond([functionCall('submit_diagnosis_outcome', {})]);
    await provider.generate(request({ toolChoice: { mode: 'specific', name: 'submit_diagnosis_outcome' } }));
    expect(createMock.mock.calls[0]![0].tool_choice).toEqual({ type: 'function', name: 'submit_diagnosis_outcome' });
  });

  it('replays output items as received and matches the result by call_id', async () => {
    const reasoning = { type: 'reasoning', id: 'rs_1', summary: [], encrypted_content: 'opaque' };
    const call = functionCall('search_error_codes', { codes: null }, 'call-9');
    respond([reasoning, call]);
    const first = await provider.generate(request());
    expect(first.calls).toEqual([{ id: 'call-9', name: 'search_error_codes', arguments: {} }]);

    await provider.generate(
      request({
        items: [
          { kind: 'user_text', text: 'u' },
          { kind: 'assistant_text', text: 'a' },
          { kind: 'assistant_turn', calls: first.calls, text: first.text, continuation: first.continuation },
          { kind: 'tool_result', callId: 'call-9', name: 'search_error_codes', output: '{}' },
        ],
      }),
    );

    expect(createMock.mock.calls[1]![0].input).toEqual([
      { role: 'user', content: 'u' },
      { role: 'assistant', content: 'a' },
      reasoning,
      call,
      { type: 'function_call_output', call_id: 'call-9', output: '{}' },
    ]);
  });

  it('reads message text and the status', async () => {
    respond([{ type: 'message', content: [{ type: 'output_text', text: 'Plain answer.' }] }], {
      status: 'incomplete',
    });
    await expect(provider.generate(request())).resolves.toMatchObject({
      calls: [],
      text: 'Plain answer.',
      finishReason: 'incomplete',
    });
  });

  it('reports a forced tool that was not called', async () => {
    respond([]);
    await expect(
      provider.generate(request({ toolChoice: { mode: 'specific', name: 'submit_diagnosis_outcome' } })),
    ).rejects.toBeInstanceOf(ForcedToolNotCalledError);
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("refuses another provider's data", async () => {
    await expect(provider.generate(request({ tools: { provider: 'gemini', data: [] } }))).rejects.toMatchObject({
      code: 'AI_INVALID_RESPONSE',
    });
    expect(createMock).not.toHaveBeenCalled();
  });

  it('rejects a call without a call_id', async () => {
    respond([functionCall('search_error_codes', {}, '')]);
    await expect(provider.generate(request())).rejects.toMatchObject({ code: 'AI_INVALID_RESPONSE' });
  });
});

describe('errors', () => {
  it.each<[string, () => unknown, string]>([
    ['429', () => apiError(429, 'insufficient_quota'), 'AI_RATE_LIMITED'],
    ['401', () => apiError(401), 'AI_NOT_CONFIGURED'],
    ['403', () => apiError(403), 'AI_NOT_CONFIGURED'],
    ['400', () => apiError(400), 'AI_PROVIDER_REJECTED'],
    ['404', () => apiError(404), 'AI_PROVIDER_REJECTED'],
    ['422', () => apiError(422), 'AI_PROVIDER_REJECTED'],
    ['502', () => apiError(502), 'AI_PROVIDER_UNAVAILABLE'],
    ['a connection failure', () => new APIConnectionError({ message: 'offline' }), 'AI_PROVIDER_UNAVAILABLE'],
    ['an SDK timeout', () => new APIConnectionTimeoutError(), 'AI_TIMEOUT'],
    ['anything else', () => new Error('unexpected'), 'AI_INVALID_RESPONSE'],
  ])('maps %s', async (_label, error, code) => {
    createMock.mockRejectedValue(error());
    await expect(provider.generate(request())).rejects.toMatchObject({ code });
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['rate_limit_exceeded', 'AI_RATE_LIMITED'],
    ['server_error', 'AI_PROVIDER_UNAVAILABLE'],
    ['invalid_prompt', 'AI_INVALID_RESPONSE'],
  ])('treats a failed response (%s) as an error, even on a forced tool', async (providerCode, code) => {
    respond([], { status: 'failed', error: { code: providerCode } });
    await expect(
      provider.generate(request({ toolChoice: { mode: 'specific', name: 'submit_diagnosis_outcome' } })),
    ).rejects.toMatchObject({ code });
  });

  it('is not configured without a key', async () => {
    vi.resetModules();
    const fresh = await import('../../src/services/ai/providers/openai.js');
    const { env: freshEnv } = await import('../../src/config/env.js');
    freshEnv.OPENAI_API_KEY = undefined;
    const unconfigured = fresh.createOpenAiProvider();

    await expect(
      unconfigured.generate(request({ tools: unconfigured.prepareTools(diagnosisToolSpecs) })),
    ).rejects.toMatchObject({ code: 'AI_NOT_CONFIGURED' });
    expect(createMock).not.toHaveBeenCalled();
  });

  it('logs as openai.provider_failure without the key, even partly masked', async () => {
    createMock.mockRejectedValue(
      new Error(`Incorrect API key provided: sk-proj-ab********wxyz and ${env.OPENAI_API_KEY}`),
    );
    await expect(provider.generate(request(), { round: 1 })).rejects.toBeDefined();

    const line = String(errorLog.mock.calls[0]![0]);
    expect(JSON.parse(line)).toMatchObject({ event: 'openai.provider_failure', round: 1, model: 'test-model' });
    expect(line).not.toContain('sk-');
  });
});
