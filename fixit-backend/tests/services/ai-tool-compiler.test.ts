import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { compileToolSchema, SchemaIncompatibleError } from '../../src/services/ai/tools/schema.js';
import {
  diagnosisOutcomeSchema,
  findReplacementPartsArgsSchema,
  getRepairStepsArgsSchema,
  searchErrorCodeArgsSchema,
  submitDiagnosisOutcomeSchema,
} from '../../src/validators/ai.validator.js';

const compile = (schema: z.ZodObject) => compileToolSchema('test_tool', schema);

const properties = (schema: z.ZodObject) => compile(schema).properties as Record<string, unknown>;

function failureOf(schema: z.ZodObject): SchemaIncompatibleError {
  try {
    compile(schema);
  } catch (error) {
    expect(error).toBeInstanceOf(SchemaIncompatibleError);
    return error as SchemaIncompatibleError;
  }
  throw new Error('Expected the schema to be rejected');
}

const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: 'null' }] });
const text = (maxLength: number) => ({ type: 'string', minLength: 1, maxLength });
const list = (maxItems: number, maxLength: number) => ({ type: 'array', maxItems, items: text(maxLength) });

// Descriptions are asserted word for word by the Gemini request snapshot.
const described = (schema: Record<string, unknown>) => ({ ...schema, description: expect.any(String) });

describe('compileToolSchema: the four diagnosis argument schemas', () => {
  it('compiles search_error_codes arguments', () => {
    expect(compile(searchErrorCodeArgsSchema)).toStrictEqual({
      type: 'object',
      properties: { codes: described(list(8, 16)) },
      additionalProperties: false,
    });
  });

  it('compiles get_repair_steps arguments from the input side of its transform', () => {
    expect(compile(getRepairStepsArgsSchema)).toStrictEqual({
      type: 'object',
      properties: { errorCode: described(text(36)) },
      required: ['errorCode'],
      additionalProperties: false,
    });
  });

  it('compiles find_replacement_parts arguments', () => {
    expect(compile(findReplacementPartsArgsSchema)).toStrictEqual({
      type: 'object',
      properties: {
        component: described(text(120)),
        partNumber: described(nullable({ type: 'string', maxLength: 64 })),
      },
      required: ['component'],
      additionalProperties: false,
    });
  });

  it('compiles submit_diagnosis_outcome arguments without its hidden bounds', () => {
    const string = { type: 'string' };
    const strings = { type: 'array', items: string };
    expect(compile(submitDiagnosisOutcomeSchema)).toStrictEqual({
      type: 'object',
      properties: {
        reply: described(string),
        outcome: { type: 'string', enum: diagnosisOutcomeSchema.options },
        followUpQuestion: described(nullable(string)),
        suspectedComponents: described(nullable(strings)),
        diagnosticFacts: described(nullable(strings)),
        component: described(nullable(string)),
        partNumber: described(nullable(string)),
        troubleshootingSteps: described(nullable(strings)),
      },
      required: ['reply', 'outcome'],
      additionalProperties: false,
    });
  });
});

describe("compileToolSchema: modelBounds: 'hidden'", () => {
  const bounded = z.object({
    text: z.string().min(1).max(5),
    list: z.array(z.number().min(1).max(2)).min(1).max(3).nullable(),
  });

  it('hides every bound of the flagged schema and everything inside it', () => {
    expect(compile(bounded.meta({ modelBounds: 'hidden' }))).toStrictEqual({
      type: 'object',
      properties: { text: { type: 'string' }, list: nullable({ type: 'array', items: { type: 'number' } }) },
      required: ['text', 'list'],
      additionalProperties: false,
    });
  });

  it('leaves siblings of a flagged field bounded', () => {
    expect(
      properties(z.object({ a: z.string().max(5).meta({ modelBounds: 'hidden' }), b: z.string().max(5) })),
    ).toStrictEqual({ a: { type: 'string' }, b: { type: 'string', maxLength: 5 } });
  });

  it('keeps the bounds without the flag, and Zod enforces them either way', () => {
    expect(properties(bounded).text).toStrictEqual(text(5));
    expect(submitDiagnosisOutcomeSchema.safeParse({ reply: 'x'.repeat(4001), outcome: 'UNRESOLVED' }).success).toBe(
      false,
    );
  });

  it('does not let the flag admit an unsupported keyword', () => {
    expect(failureOf(z.object({ a: z.string().regex(/a/).meta({ modelBounds: 'hidden' }) }))).toMatchObject({
      keyword: 'pattern',
    });
  });
});

describe('compileToolSchema: normalization', () => {
  it('closes nested objects, including inside arrays and nullable branches', () => {
    const inner = z.object({ a: z.string() });
    const closed = {
      type: 'object',
      properties: { a: { type: 'string' } },
      required: ['a'],
      additionalProperties: false,
    };

    expect(properties(z.object({ one: inner, many: z.array(inner), maybe: inner.nullable() }))).toStrictEqual({
      one: closed,
      many: { type: 'array', items: closed },
      maybe: nullable(closed),
    });
  });

  it('accepts an already strict object', () => {
    expect(compile(z.strictObject({})).additionalProperties).toBe(false);
  });

  it('writes bare nullable primitives as anyOf and keeps the description', () => {
    expect(
      properties(z.object({ a: z.string().nullable(), b: z.boolean().nullable().describe('Flag.') })),
    ).toStrictEqual({
      a: nullable({ type: 'string' }),
      b: { description: 'Flag.', ...nullable({ type: 'boolean' }) },
    });
  });

  it('keeps descriptions and treats a property named like a keyword as a property', () => {
    expect(properties(z.object({ pattern: z.string().describe('A name.') }))).toStrictEqual({
      pattern: { type: 'string', description: 'A name.' },
    });
  });

  it('removes the $schema dialect marker', () => {
    expect(compile(z.object({}))).not.toHaveProperty('$schema');
  });

  it('does not change what Zod validates', () => {
    compile(getRepairStepsArgsSchema);
    expect(getRepairStepsArgsSchema.parse({ errorCode: ' fe ' })).toEqual({ errorCode: 'FE' });
  });
});

describe('compileToolSchema: allowlist', () => {
  it.each([
    ['pattern', z.string().regex(/^a/), 'pattern'],
    ['string format', z.email(), 'format'],
    ['literal', z.literal('a'), 'const'],
    ['exclusive bound', z.number().positive(), 'exclusiveMinimum'],
    ['default', z.string().default('a'), 'default'],
    ['custom metadata', z.string().meta({ secret: true }), 'secret'],
    ['unknown modelBounds value', z.string().meta({ modelBounds: 'shown' }), 'modelBounds'],
    ['general union', z.union([z.string().min(1), z.number()]), 'anyOf'],
    ['primitive union', z.union([z.string(), z.number()]), 'type'],
    ['tuple', z.tuple([z.string()]), 'prefixItems'],
    ['record', z.record(z.string(), z.string()), 'propertyNames'],
    ['open object', z.looseObject({}), 'additionalProperties'],
    ['catchall', z.object({}).catchall(z.string()), 'additionalProperties'],
  ])('rejects %s instead of dropping it', (_label, field, keyword) => {
    expect(failureOf(z.object({ field }))).toMatchObject({ tool: 'test_tool', keyword });
  });

  it('names the tool, path and keyword of a nested failure', () => {
    const error = failureOf(z.object({ list: z.array(z.object({ id: z.uuid() })) }));

    expect(error).toMatchObject({ path: 'properties.list.items.properties.id' });
    expect(error.message).toBe(
      'Tool "test_tool": unsupported schema keyword "format" at properties.list.items.properties.id',
    );
  });

  it('rejects types JSON Schema cannot represent', () => {
    expect(failureOf(z.object({ when: z.date() }))).toMatchObject({ keyword: 'unrepresentable' });
  });
});
