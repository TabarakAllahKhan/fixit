import type { z } from 'zod';
import type { PartsDto, SubmitDiagnosisOutcome } from '../../../validators/ai.validator.js';
import type { ApprovedRepairSequence } from '../../knowledge.service.js';
import type { OrchestratorInput } from '../orchestrator.js';

// What the tools of one turn have produced. The backend decides what is used.
export type ToolState = {
  final?: SubmitDiagnosisOutcome;
  parts?: PartsDto;
  partsComponent?: string;
  // The part a follow-up search must repeat, whatever the model names.
  repeatComponent?: string;
  // What happened to the lookup. Only RAN means a search actually completed.
  partsStatus?: 'RAN' | 'DISABLED' | 'FAILED' | 'RESTRICTED' | 'NO_MODEL';
  repairSequence?: ApprovedRepairSequence;
};

// Trusted identity and ownership come from here only, never from tool arguments.
export type ToolContext = { input: OrchestratorInput; state: ToolState };

export type ToolDefinition<S extends z.ZodObject = z.ZodObject> = {
  name: string;
  description: string;
  // The one authority: it validates the arguments and is the source of the
  // model-facing schema.
  input: S;
  execute(args: z.output<S>, context: ToolContext): Promise<unknown>;
};

export function defineTool<S extends z.ZodObject>(definition: ToolDefinition<S>): ToolDefinition<S> {
  return definition;
}
