import { setTimeout as sleep } from 'node:timers/promises';
import OpenAI, { APIConnectionError, APIConnectionTimeoutError, APIUserAbortError } from 'openai';
import { env } from '../../../config/env.js';
import { logAiProviderFailure } from '../../../utils/aiDiagnostics.js';
import { ForcedToolNotCalledError } from '../../../utils/aiErrors.js';
import { HttpError } from '../../../utils/httpError.js';
import { SchemaIncompatibleError } from '../tools/schema.js';
import type {
  AiProvider,
  ConversationItem,
  JsonSchema,
  ModelRequest,
  ModelResponse,
  PreparedTools,
  ToolCall,
  ToolSpec,
} from '../types.js';
import { providerError } from './errors.js';

// The OpenAI adapter (Responses API): every OpenAI-specific request and response
// shape stays in this module. It translates formats only; it never runs tools or
// reads identity. Requests are stateless (`store: false`).

// Retry policy, the same as Gemini's (decision D7): only 500/503/504, at most 2
// retries, one shared deadline, never 429. The SDK's own retry also covers 408,
// 409, 429 and connection errors, so it is turned off.
const RETRY_STATUSES = new Set([500, 503, 504]);
const RETRY_DELAYS_MS = [1000, 2000];

// Where a `null` was introduced by the strict rewrite. `*` stands for array items.
type NullablePath = string[];

type OpenAiFunctionTool = {
  type: 'function';
  name: string;
  description: string;
  strict: true;
  parameters: JsonSchema;
};

type OpenAiTools = {
  declarations: OpenAiFunctionTool[];
  nullablePaths: ReadonlyMap<string, readonly NullablePath[]>;
};

// Output items are replayed exactly as received, including reasoning items.
type OutputItem = { type: string; [key: string]: unknown };

let client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!env.OPENAI_API_KEY) {
    throw providerError('NOT_CONFIGURED');
  }
  if (!client) {
    client = new OpenAI({
      apiKey: env.OPENAI_API_KEY,
      // Set explicitly so stray OPENAI_* variables cannot redirect requests or
      // turn on SDK logging, which would print conversation content.
      baseURL: 'https://api.openai.com/v1',
      adminAPIKey: null,
      organization: null,
      project: null,
      webhookSecret: null,
      logLevel: 'off',
    });
  }
  return client;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

// Strict mode schema rules. Every keyword has a declared outcome, as in the
// Gemini adapter: these are sent unchanged, `anyOf [X, null]` is kept, an
// optional property is rewritten to required and nullable, and anything else is
// rejected. Nothing is dropped.
const PASSED_KEYWORDS = new Set([
  'type',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'enum',
  'description',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'minimum',
  'maximum',
]);

function isNullable(schema: JsonSchema): boolean {
  return Array.isArray(schema.anyOf) && (schema.anyOf as JsonSchema[]).some((branch) => branch.type === 'null');
}

function toStrictSchema(
  tool: string,
  schema: JsonSchema,
  nullablePaths: NullablePath[],
  path: string[] = [],
  label = '',
): JsonSchema {
  const { anyOf, properties, items, required, ...rest } = schema;
  const at = (segment: string) => (label ? `${label}.${segment}` : segment);
  const reject = (keyword: string, where = label): never => {
    throw new SchemaIncompatibleError(tool, where, keyword);
  };

  const unsupported = Object.keys(rest).find((keyword) => !PASSED_KEYWORDS.has(keyword));
  if (unsupported) reject(unsupported);
  if ('type' in rest && typeof rest.type !== 'string') reject('type');
  if ('additionalProperties' in rest && rest.additionalProperties !== false) reject('additionalProperties');
  // Strict mode requires it on every object; the compiler always sets it.
  if (rest.type === 'object' && rest.additionalProperties !== false) reject('additionalProperties');

  if (anyOf) {
    const branches = anyOf as JsonSchema[];
    const values = branches.filter((branch) => branch.type !== 'null');
    // OpenAI also forbids a union at the root.
    if (path.length === 0 || branches.length !== 2 || values.length !== 1) reject('anyOf');
    const nullIndex = branches.findIndex((branch) => branch.type === 'null');
    const extra = Object.keys(branches[nullIndex]!).find((keyword) => keyword !== 'type');
    if (extra) reject(extra, at(`anyOf.${nullIndex}`));
    return {
      ...rest,
      anyOf: branches.map((branch) =>
        branch.type === 'null' ? branch : toStrictSchema(tool, branch, nullablePaths, path, label),
      ),
    };
  }

  const result: JsonSchema = { ...rest };
  if (properties) {
    const declared = new Set((required as string[] | undefined) ?? []);
    result.properties = Object.fromEntries(
      Object.entries(properties as Record<string, JsonSchema>).map(([name, child]) => {
        const converted = toStrictSchema(tool, child, nullablePaths, [...path, name], at(`properties.${name}`));
        // A property that already accepts null keeps it: Zod receives it as sent.
        if (declared.has(name) || isNullable(child)) return [name, converted];
        nullablePaths.push([...path, name]);
        const { description, ...value } = converted;
        return [
          name,
          {
            ...(description === undefined ? {} : { description }),
            anyOf: [value, { type: 'null' }],
          },
        ];
      }),
    );
    result.required = Object.keys(properties as Record<string, JsonSchema>);
  } else if (required) {
    result.required = required;
  }
  if (items) result.items = toStrictSchema(tool, items as JsonSchema, nullablePaths, [...path, '*'], at('items'));
  return result;
}

function prepareTools(specs: readonly ToolSpec[]): PreparedTools {
  const nullablePaths = new Map<string, NullablePath[]>();
  const declarations = specs.map((spec): OpenAiFunctionTool => {
    if (spec.parameters.type !== 'object') throw new SchemaIncompatibleError(spec.name, '', 'type');
    const paths: NullablePath[] = [];
    const parameters = toStrictSchema(spec.name, spec.parameters, paths);
    nullablePaths.set(spec.name, paths);
    return { type: 'function', name: spec.name, description: spec.description, strict: true, parameters };
  });
  const data: OpenAiTools = { declarations, nullablePaths };
  return { provider: 'openai', data };
}

// Prepared tools and continuations are readable only by the adapter that made them.
function ownData(value: PreparedTools): unknown {
  if (value.provider !== 'openai') throw new Error(`OpenAI cannot read ${value.provider} data`);
  return value.data;
}

function removeNullAt(value: unknown, [head, ...tail]: NullablePath): void {
  if (head === '*') {
    if (Array.isArray(value)) for (const entry of value) removeNullAt(entry, tail);
    return;
  }
  const record = asRecord(value);
  if (!record || head === undefined || !Object.hasOwn(record, head)) return;
  if (tail.length > 0) removeNullAt(record[head], tail);
  else if (record[head] === null) delete record[head];
}

// Reverses only the strict rewrite, so an optional argument sent as `null`
// reaches Zod as omitted. Anything that is not a JSON object is passed on as
// received, for the executor to reject.
function cleanArguments(raw: unknown, paths: readonly NullablePath[]): unknown {
  if (typeof raw !== 'string' || paths.length === 0) return raw;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return raw;
  }
  if (!asRecord(parsed)) return raw;
  for (const path of paths) removeNullAt(parsed, path);
  return parsed;
}

function toInput(item: ConversationItem): unknown[] {
  switch (item.kind) {
    case 'user_text':
      return [{ role: 'user', content: item.text }];
    case 'assistant_text':
      return [{ role: 'assistant', content: item.text }];
    case 'assistant_turn':
      if (item.continuation.provider !== 'openai') {
        throw new Error(`OpenAI cannot read ${item.continuation.provider} data`);
      }
      return item.continuation.data as OutputItem[];
    case 'tool_result':
      return [{ type: 'function_call_output', call_id: item.callId, output: item.output }];
  }
}

function outputItem(value: unknown): OutputItem | null {
  const record = asRecord(value);
  return typeof record?.type === 'string' ? (record as OutputItem) : null;
}

function functionCalls(items: readonly OutputItem[], tools: OpenAiTools): ToolCall[] {
  return items
    .filter((item) => item.type === 'function_call')
    .map((item) => {
      // Without a call id the result could not be matched back to the call.
      if (typeof item.call_id !== 'string' || item.call_id === '') throw providerError('INVALID_RESPONSE');
      const name = typeof item.name === 'string' ? item.name : '';
      return {
        id: item.call_id,
        name,
        arguments: cleanArguments(item.arguments, tools.nullablePaths.get(name) ?? []),
      };
    });
}

function outputText(items: readonly OutputItem[]): string {
  return items
    .filter((item) => item.type === 'message' && Array.isArray(item.content))
    .flatMap((item) => item.content as unknown[])
    .map((part) => {
      const record = asRecord(part);
      return record?.type === 'output_text' && typeof record.text === 'string' ? record.text : '';
    })
    .join('');
}

function statusOf(error: unknown): number | undefined {
  const status = asRecord(error)?.status;
  return typeof status === 'number' ? status : undefined;
}

function toHttpError(error: unknown): HttpError {
  if (error instanceof HttpError) return error;
  if (error instanceof APIUserAbortError || error instanceof APIConnectionTimeoutError) {
    return providerError('TIMEOUT');
  }
  if (error instanceof APIConnectionError) return providerError('UNAVAILABLE');

  const status = statusOf(error);
  if (status === 429) return providerError('RATE_LIMITED');
  if (status === 401 || status === 403) return providerError('AUTH');
  // 404 is an unknown model or one the key cannot use.
  if (status === 400 || status === 404 || status === 422) return providerError('REJECTED');
  if (status !== undefined && status >= 500) return providerError('UNAVAILABLE');
  return providerError('INVALID_RESPONSE');
}

// A request that succeeds over HTTP can still report that generation failed.
function assertNotFailed(response: Record<string, unknown>): void {
  if (response.status !== 'failed') return;
  const code = asRecord(response.error)?.code;
  const failure = Object.assign(new Error('OpenAI response failed'), {
    code,
    status: code === 'rate_limit_exceeded' ? 429 : code === 'server_error' ? 500 : undefined,
  });
  throw failure;
}

async function createWithRetry(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const openai = getClient();
  // One deadline for every attempt and backoff, so the worst case stays
  // OPENAI_TIMEOUT_MS.
  const signal = AbortSignal.timeout(env.OPENAI_TIMEOUT_MS);
  try {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return (await openai.responses.create(body as never, {
          signal,
          timeout: env.OPENAI_TIMEOUT_MS,
          maxRetries: 0,
        })) as unknown as Record<string, unknown>;
      } catch (error) {
        const delay = RETRY_DELAYS_MS[attempt];
        if (delay === undefined || !RETRY_STATUSES.has(statusOf(error) ?? 0)) throw error;
        await sleep(delay, undefined, { signal });
      }
    }
  } catch (error) {
    // The backoff sleep and the SDK report an expired deadline differently.
    throw signal.aborted ? new APIUserAbortError() : error;
  }
}

async function generate(request: ModelRequest, diagnostics?: { round: number }): Promise<ModelResponse> {
  try {
    const tools = ownData(request.tools) as OpenAiTools;
    const response = await createWithRetry({
      model: env.OPENAI_MODEL,
      instructions: request.system,
      input: request.items.flatMap(toInput),
      tools: tools.declarations,
      tool_choice:
        request.toolChoice.mode === 'any' ? 'required' : { type: 'function', name: request.toolChoice.name },
      parallel_tool_calls: false,
      max_output_tokens: env.OPENAI_MAX_OUTPUT_TOKENS,
      // Stateless: the orchestrator owns the bounded history and replays it.
      // Reasoning items then carry `encrypted_content` without being asked.
      store: false,
    });
    assertNotFailed(response);

    const output = (Array.isArray(response.output) ? response.output : [])
      .map(outputItem)
      .filter((item): item is OutputItem => item !== null);
    const calls = functionCalls(output, tools);

    if (request.toolChoice.mode === 'specific' && calls.length === 0) {
      throw new ForcedToolNotCalledError();
    }

    return {
      calls,
      text: outputText(output),
      continuation: { provider: 'openai', data: output },
      ...(typeof response.status === 'string' ? { finishReason: response.status } : {}),
    };
  } catch (error) {
    if (!(error instanceof HttpError)) {
      logAiProviderFailure('openai', {
        model: env.OPENAI_MODEL,
        error,
        round: diagnostics?.round,
        toolChoice: request.toolChoice,
      });
    }
    throw toHttpError(error);
  }
}

export function createOpenAiProvider(): AiProvider {
  return {
    name: 'openai',
    get model() {
      // The env schema requires it whenever this provider is selected.
      return env.OPENAI_MODEL ?? '';
    },
    prepareTools,
    generate,
  };
}
