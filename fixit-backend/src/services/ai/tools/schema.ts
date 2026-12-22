import { z } from 'zod';
import type { JsonSchema } from '../types.js';

// Compiles a tool's Zod argument schema into the provider-neutral JSON Schema
// subset. Zod stays the only authority for executed arguments. Nothing is
// dropped to make a schema fit: a keyword outside the subset throws.
//
// The one declared exception: `.meta({ modelBounds: 'hidden' })` keeps the
// length, size and range limits of that schema and everything inside it out of
// the model-facing schema. Zod still enforces them.
//
// Limit: `z.toJSONSchema` itself omits `.refine()` / `.superRefine()` checks, so
// the compiler cannot see them. Zod still enforces them on every call.

export class SchemaIncompatibleError extends Error {
  readonly tool: string;
  readonly path: string;
  readonly keyword: string;

  constructor(tool: string, path: string, keyword: string, options?: ErrorOptions) {
    super(`Tool "${tool}": unsupported schema keyword "${keyword}" at ${path || '(root)'}`, options);
    this.name = 'SchemaIncompatibleError';
    this.tool = tool;
    this.path = path;
    this.keyword = keyword;
  }
}

// Keywords whose values hold no nested schema and are copied unchanged.
const VALUE_KEYWORDS = new Set([
  'required',
  'enum',
  'description',
]);

// Copied unchanged too, unless the schema hides its bounds.
const BOUND_KEYWORDS = new Set([
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'minimum',
  'maximum',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Zod writes a nullable primitive with no other constraint as
// `type: [X, "null"]`. Express it as the subset's `anyOf` form (same meaning).
function toNullableAnyOf(node: Record<string, unknown>): Record<string, unknown> {
  const { type, description, ...rest } = node;
  if (!Array.isArray(type) || type.length !== 2 || !type.includes('null') || Object.keys(rest).length > 0) {
    return node;
  }
  return {
    ...(description === undefined ? {} : { description }),
    anyOf: [{ type: type.find((entry) => entry !== 'null') }, { type: 'null' }],
  };
}

function isNullSchema(value: unknown): boolean {
  return isRecord(value) && value.type === 'null' && Object.keys(value).length === 1;
}

function compileNode(tool: string, value: unknown, path: string, hideBounds = false): JsonSchema {
  const fail = (keyword: string): never => {
    throw new SchemaIncompatibleError(tool, path, keyword);
  };
  if (!isRecord(value)) return fail('schema');

  const { modelBounds, ...declared } = value;
  if (modelBounds !== undefined && modelBounds !== 'hidden') return fail('modelBounds');
  const hidden = hideBounds || modelBounds === 'hidden';
  const node = toNullableAnyOf(declared);
  const at = (segment: string) => (path ? `${path}.${segment}` : segment);
  const result: JsonSchema = {};

  for (const [key, entry] of Object.entries(node)) {
    if (VALUE_KEYWORDS.has(key)) {
      result[key] = entry;
    } else if (BOUND_KEYWORDS.has(key)) {
      if (!hidden) result[key] = entry;
    } else if (key === 'type') {
      result.type = typeof entry === 'string' ? entry : fail(key);
    } else if (key === 'properties' && isRecord(entry)) {
      result.properties = Object.fromEntries(
        Object.entries(entry).map(([name, child]) => [name, compileNode(tool, child, at(`properties.${name}`), hidden)]),
      );
    } else if (key === 'items') {
      result.items = compileNode(tool, entry, at('items'), hidden);
    } else if (key === 'anyOf') {
      // Only `X | null`; general unions are outside the subset.
      if (!Array.isArray(entry) || entry.length !== 2 || entry.filter(isNullSchema).length !== 1) fail(key);
      result.anyOf = (entry as unknown[]).map((child, index) => compileNode(tool, child, at(`anyOf.${index}`), hidden));
    } else if (key === 'additionalProperties' && entry === false) {
      result.additionalProperties = false;
    } else {
      fail(key);
    }
  }

  // `io: 'input'` leaves this out. Zod strips unknown keys either way.
  if (result.type === 'object') result.additionalProperties = false;
  return result;
}

export function compileToolSchema(tool: string, schema: z.ZodObject): JsonSchema {
  let generated: Record<string, unknown>;
  try {
    // `input` describes what the model must send, so transforms are allowed.
    generated = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'throw' });
  } catch (error) {
    throw new SchemaIncompatibleError(tool, '', 'unrepresentable', { cause: error });
  }
  // `$schema` is dialect metadata, not a constraint.
  const { $schema: _dialect, ...body } = generated;
  return compileNode(tool, body, '');
}
