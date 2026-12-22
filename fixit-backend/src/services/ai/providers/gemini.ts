import { GoogleGenAI } from '@google/genai';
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

// The Gemini adapter: every Gemini-specific request and response shape stays in
// this module. It translates formats only; it never runs tools or reads
// identity. One stateless interaction is created per call. The SDK retries only
// transient 500/503/504 errors (at most 2 retries, one shared deadline); there
// are no SDK continuation hops and no parallel model calls for a single turn.

type GeminiFunctionDeclaration = {
  type: 'function';
  name: string;
  description: string;
  parameters: JsonSchema;
};

// Steps are passed through verbatim when replaying stateless history. Gemini
// may attach fields such as `signature` to model-generated steps; dropping them
// would invalidate the next request.
type GeminiStep = { type: string; [key: string]: unknown };

type GeminiInteractionLike = {
  id?: string;
  status?: string;
  output_text?: string;
  outputText?: string;
  steps?: unknown;
};

let client: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (!env.GOOGLE_API_KEY) {
    throw providerError('NOT_CONFIGURED');
  }
  if (!client) {
    // Retry policy is set explicitly per request in generate, so a
    // future SDK default cannot change it.
    client = new GoogleGenAI({ apiKey: env.GOOGLE_API_KEY });
  }
  return client;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : undefined;
}

function statusOf(error: unknown): number | undefined {
  const record = asRecord(error);
  if (!record) return undefined;
  for (const candidate of [record.status, record.code, asRecord(record.response)?.status]) {
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate;
  }
  return undefined;
}

function codeOf(error: unknown): string | undefined {
  const record = asRecord(error);
  if (!record) return undefined;
  for (const candidate of [record.code, asRecord(record.error)?.code, record.type, asRecord(record.error)?.type]) {
    if (typeof candidate === 'string') return candidate;
  }
  return undefined;
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  const record = asRecord(error);
  if (!record) return '';
  for (const candidate of [record.message, asRecord(record.error)?.message]) {
    if (typeof candidate === 'string') return candidate;
  }
  return '';
}

function textMatches(error: unknown, pattern: RegExp): boolean {
  return pattern.test(`${codeOf(error) ?? ''} ${messageOf(error)}`);
}

function isQuotaFailure(error: unknown): boolean {
  return statusOf(error) === 429 || textMatches(error, /resource[_-]?exhausted|quota|rate[_-]?limit|too many requests|\b429\b/i);
}

function isPermissionFailure(error: unknown): boolean {
  return (
    statusOf(error) === 403 ||
    textMatches(error, /permission[_-]?denied|permission denied|not permitted|\b403\b/i)
  );
}

function isTimeout(error: unknown): boolean {
  if (error instanceof Error && ['AbortError', 'APIUserAbortError', 'TimeoutError'].includes(error.name)) {
    return true;
  }
  const record = asRecord(error);
  const name = record?.name;
  return (
    (typeof name === 'string' && ['AbortError', 'APIUserAbortError', 'TimeoutError'].includes(name)) ||
    /timed out|timeout/i.test(messageOf(error))
  );
}

function toHttpError(error: unknown): HttpError {
  if (error instanceof HttpError) return error;

  const status = statusOf(error);
  if (isQuotaFailure(error)) return providerError('RATE_LIMITED');
  if (isPermissionFailure(error) || status === 401) return providerError('AUTH');
  if (isTimeout(error)) return providerError('TIMEOUT');
  if (status === 400 || status === 422) return providerError('REJECTED');
  if (status !== undefined && status >= 500) return providerError('UNAVAILABLE');
  return providerError('INVALID_RESPONSE');
}

// Every neutral schema keyword has a declared outcome: these are sent unchanged,
// `anyOf [X, null]` is rewritten to X, and anything else is rejected. `type` must
// be a single string and `additionalProperties` must be `false`. Nothing is
// dropped silently.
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

// Gemini's function schema subset gets the plain type for a nullable field.
// Omission and null are equivalent at the Zod boundary, and the descriptions
// tell the model how to omit them.
function toGeminiSchema(tool: string, schema: JsonSchema, path = ''): JsonSchema {
  const { anyOf, properties, items, ...rest } = schema;
  const at = (segment: string) => (path ? `${path}.${segment}` : segment);
  const unsupported = Object.keys(rest).find((keyword) => !PASSED_KEYWORDS.has(keyword));
  if (unsupported) throw new SchemaIncompatibleError(tool, path, unsupported);
  // Both values are sent unchanged, so their shape is checked too: a type list or
  // a nested schema would reach Gemini without passing through this function.
  if ('type' in rest && typeof rest.type !== 'string') {
    throw new SchemaIncompatibleError(tool, path, 'type');
  }
  if ('additionalProperties' in rest && rest.additionalProperties !== false) {
    throw new SchemaIncompatibleError(tool, path, 'additionalProperties');
  }

  if (anyOf) {
    const branches = anyOf as JsonSchema[];
    const values = branches.filter((branch) => branch.type !== 'null');
    if (branches.length !== 2 || values.length !== 1) throw new SchemaIncompatibleError(tool, path, 'anyOf');
    // The null branch is discarded, so it may hold nothing but its type.
    const nullIndex = branches.findIndex((branch) => branch.type === 'null');
    const extra = Object.keys(branches[nullIndex]!).find((keyword) => keyword !== 'type');
    if (extra) throw new SchemaIncompatibleError(tool, at(`anyOf.${nullIndex}`), extra);
    return { ...rest, ...toGeminiSchema(tool, values[0]!, path) };
  }
  return {
    ...rest,
    ...(properties
      ? {
          properties: Object.fromEntries(
            Object.entries(properties as Record<string, JsonSchema>).map(([name, child]) => [
              name,
              toGeminiSchema(tool, child, at(`properties.${name}`)),
            ]),
          ),
        }
      : {}),
    ...(items ? { items: toGeminiSchema(tool, items as JsonSchema, at('items')) } : {}),
  };
}

// Native Gemini Interactions API function declarations.
function prepareTools(specs: readonly ToolSpec[]): PreparedTools {
  const declarations: GeminiFunctionDeclaration[] = specs.map((spec) => ({
    type: 'function',
    name: spec.name,
    description: spec.description,
    parameters: toGeminiSchema(spec.name, spec.parameters),
  }));
  return { provider: 'gemini', data: declarations };
}

// Prepared tools and continuations are readable only by the adapter that made them.
function ownData(value: PreparedTools): unknown {
  if (value.provider !== 'gemini') throw new Error(`Gemini cannot read ${value.provider} data`);
  return value.data;
}

function toSteps(item: ConversationItem): GeminiStep[] {
  switch (item.kind) {
    case 'user_text':
      return [{ type: 'user_input', content: [{ type: 'text', text: item.text }] }];
    case 'assistant_text':
      return [{ type: 'model_output', content: [{ type: 'text', text: item.text }] }];
    case 'assistant_turn':
      // All model-generated steps exactly as received, including thoughts and
      // signatures.
      return ownData(item.continuation) as GeminiStep[];
    case 'tool_result':
      return [
        {
          type: 'function_result',
          name: item.name,
          call_id: item.callId,
          result: [{ type: 'text', text: item.output }],
        },
      ];
  }
}

function stepRecord(value: unknown): GeminiStep | null {
  const record = asRecord(value);
  return typeof record?.type === 'string' ? (record as GeminiStep) : null;
}

function functionCalls(steps: readonly GeminiStep[]): ToolCall[] {
  return steps
    .filter((step) => step.type === 'function_call')
    .map((step) => ({
      id: typeof step.id === 'string' ? step.id : '',
      name: typeof step.name === 'string' ? step.name : '',
      arguments: step.arguments,
    }));
}

function outputText(interaction: GeminiInteractionLike): string {
  if (typeof interaction.output_text === 'string') return interaction.output_text;
  if (typeof interaction.outputText === 'string') return interaction.outputText;
  return '';
}

function generationConfig(request: ModelRequest): Record<string, unknown> {
  return {
    thinking_level: env.GEMINI_THINKING_LEVEL,
    max_output_tokens: env.GEMINI_MAX_OUTPUT_TOKENS,
    tool_choice:
      request.toolChoice.mode === 'any'
        ? 'any'
        : { allowed_tools: { mode: 'any', tools: [request.toolChoice.name] } },
  };
}

async function generate(request: ModelRequest, diagnostics?: { round: number }): Promise<ModelResponse> {
  try {
    const params = {
      // The validated env value is the single approved free-tier model. It is
      // never overridden per request and there is no fallback model.
      model: env.GEMINI_MODEL,
      generation_config: generationConfig(request),
      system_instruction: request.system,
      input: request.items.flatMap(toSteps),
      tools: ownData(request.tools),
      // Stateless: the orchestrator owns the bounded history and replays it.
      store: false,
    };
    const interaction = (await getClient().interactions.create(
      { automatic_continuation: false, ...params } as never,
      {
        // Bounded retry for transient overload only (500/503/504). 429 is not
        // retried: on the free tier that is quota and a retry would burn more.
        retries: {
          strategy: 'attempt-count-backoff',
          maxRetries: 2,
          backoff: { initialInterval: 1000, exponent: 2, maxInterval: 4000 },
          retryConnectionErrors: false,
        },
        retry_codes: ['500', '503', '504'],
        // One shared deadline for every attempt in this round, so worst-case
        // time stays GEMINI_TIMEOUT_MS. An expired deadline maps to AI_TIMEOUT.
        signal: AbortSignal.timeout(env.GEMINI_TIMEOUT_MS),
      } as never,
    )) as GeminiInteractionLike;

    const rawSteps = Array.isArray(interaction.steps) ? interaction.steps : [];
    const steps = rawSteps
      .map(stepRecord)
      .filter((step): step is GeminiStep => step !== null);
    const calls = functionCalls(steps);

    // Mirrors the previous provider rejection for a forced final tool that the
    // model did not emit. Only the orchestrator's final round reacts to it with
    // the deterministic fallback; all other rounds keep the normal error path.
    if (request.toolChoice.mode === 'specific' && calls.length === 0) {
      throw new ForcedToolNotCalledError();
    }

    return {
      calls,
      text: outputText(interaction),
      continuation: { provider: 'gemini', data: steps },
      ...(typeof interaction.status === 'string' ? { finishReason: interaction.status } : {}),
    };
  } catch (error) {
    if (!(error instanceof HttpError)) {
      logAiProviderFailure('gemini', {
        model: env.GEMINI_MODEL,
        error,
        round: diagnostics?.round,
        toolChoice: request.toolChoice,
      });
    }
    throw toHttpError(error);
  }
}

export function createGeminiProvider(): AiProvider {
  return {
    name: 'gemini',
    get model() {
      return env.GEMINI_MODEL;
    },
    prepareTools,
    generate,
  };
}
