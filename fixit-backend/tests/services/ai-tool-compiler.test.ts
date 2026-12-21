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

describe('compileToolSchema: the four diagnosis argument schemas', () => {
  it('compiles search_error_codes arguments', () => {
    expect(compile(searchErrorCodeArgsSchema)).toStrictEqual({
      type: 'object',
      properties: { codes: list(8, 16) },
      additionalProperties: false,
    });
  });

  it('compiles get_repair_steps arguments from the input side of its transform', () => {
    expect(compile(getRepairStepsArgsSchema)).toStrictEqual({
      type: 'object',
      properties: { errorCode: text(36) },
      required: ['errorCode'],
      additionalProperties: false,
    });
  });

  it('compiles find_replacement_parts arguments', () => {
    expect(compile(findReplacementPartsArgsSchema)).toStrictEqual({
      type: 'object',
      properties: { component: text(120), partNumber: text(64) },
      required: ['component'],
      additionalProperties: false,
    });
  });

  it('compiles submit_diagnosis_outcome arguments with every bound kept', () => {
    expect(compile(submitDiagnosisOutcomeSchema)).toStrictEqual({
      type: 'object',
      properties: {
        reply: text(4000),
        outcome: { type: 'string', enum: diagnosisOutcomeSchema.options },
        followUpQuestion: nullable(text(1000)),
        suspectedComponents: nullable(list(5, 200)),
        diagnosticFacts: nullable(list(8, 4000)),
        component: nullable(text(200)),
        partNumber: nullable(text(64)),
        troubleshootingSteps: nullable(list(8, 500)),
      },
      required: ['reply', 'outcome'],
      additionalProperties: false,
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
    ['custom metadata', z.string().meta({ modelBounds: 'hidden' }), 'modelBounds'],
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
