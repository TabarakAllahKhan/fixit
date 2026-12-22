import type { AiFunctionDeclaration } from './provider.js';
import { diagnosisToolRegistry } from './tools/diagnosis-tools.js';
import { compileToolSchema } from './tools/schema.js';
import type { JsonSchema, ToolSpec } from './types.js';

// Compiled once at load, so a schema outside the neutral subset fails startup.
export const diagnosisToolSpecs: readonly ToolSpec[] = diagnosisToolRegistry.map((tool) => ({
  name: tool.name,
  description: tool.description,
  parameters: compileToolSchema(tool.name, tool.input),
}));

// Gemini's function schema subset gets the plain type for a nullable field.
// Omission and null are equivalent at the Zod boundary, and the descriptions
// tell the model how to omit them. Moves into the Gemini adapter in Phase 3.
function toGeminiSchema(schema: JsonSchema): JsonSchema {
  const { anyOf, properties, items, ...rest } = schema;
  // The compiler allows `anyOf` only as `X | null`.
  if (anyOf) {
    const value = (anyOf as JsonSchema[]).find((branch) => branch.type !== 'null')!;
    return { ...rest, ...toGeminiSchema(value) };
  }
  return {
    ...rest,
    ...(properties
      ? {
          properties: Object.fromEntries(
            Object.entries(properties as Record<string, JsonSchema>).map(([name, child]) => [
              name,
              toGeminiSchema(child),
            ]),
          ),
        }
      : {}),
    ...(items ? { items: toGeminiSchema(items as JsonSchema) } : {}),
  };
}

// Native Gemini Interactions API function declarations.
export const diagnosisTools: readonly AiFunctionDeclaration[] = diagnosisToolSpecs.map((spec) => ({
  type: 'function',
  name: spec.name,
  description: spec.description,
  parameters: toGeminiSchema(spec.parameters),
}));
