import { diagnosisToolRegistry } from './tools/diagnosis-tools.js';
import { compileToolSchema } from './tools/schema.js';
import type { ToolSpec } from './types.js';

// Compiled once at load, so a schema outside the neutral subset fails startup.
export const diagnosisToolSpecs: readonly ToolSpec[] = diagnosisToolRegistry.map((tool) => ({
  name: tool.name,
  description: tool.description,
  parameters: compileToolSchema(tool.name, tool.input),
}));
