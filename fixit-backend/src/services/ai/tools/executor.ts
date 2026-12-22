// Runs one tool call for any provider: find the tool, validate the arguments
// with its Zod schema, execute it and serialize the result. Every failure is a
// ToolCallError; the orchestrator fails the turn with it (no retry).
import { ZodError } from 'zod';
import { HttpError } from '../../../utils/httpError.js';
import { truncate } from '../turn-context.js';
import { diagnosisToolRegistry } from './diagnosis-tools.js';
import type { ToolContext } from './types.js';

// The model sees at most this much of a serialized tool result.
const MAX_TOOL_OUTPUT_LENGTH = 4000;

export class ToolCallError extends Error {
  readonly zodIssuePaths?: string[][];

  constructor(reason: string, zodIssuePaths?: string[][]) {
    super(reason);
    this.name = 'ToolCallError';
    this.zodIssuePaths = zodIssuePaths;
  }
}

const INVALID_ARGUMENTS = 'AI provider returned invalid tool arguments';

// Providers send arguments as an object or as a JSON string.
export function parseToolArguments(raw: unknown): unknown {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      throw new ToolCallError(INVALID_ARGUMENTS);
    }
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  throw new ToolCallError(INVALID_ARGUMENTS);
}

export async function executeToolCall(name: string, args: unknown, context: ToolContext): Promise<string> {
  const tool = diagnosisToolRegistry.find((candidate) => candidate.name === name);
  if (!tool) throw new ToolCallError('AI provider requested an unknown tool');

  let result: unknown;
  try {
    result = await tool.execute(tool.input.parse(args), context);
  } catch (error) {
    const issuePaths =
      error instanceof ZodError ? error.issues.map((issue) => issue.path.map(String)) : undefined;
    throw new ToolCallError(
      error instanceof HttpError ? error.message : 'AI tool arguments failed validation',
      issuePaths,
    );
  }
  return truncate(JSON.stringify(result), MAX_TOOL_OUTPUT_LENGTH);
}
