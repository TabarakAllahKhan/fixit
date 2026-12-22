// Read-only views of the turn input, shared by the orchestrator and the tools.
import { env } from '../../config/env.js';
import type { OrchestratorInput } from './orchestrator.js';
import {
  isRestrictedComponent,
  mentionsMicrowave,
  mentionsRestrictedFamily,
  restrictedFollowUpFamiliesFromHistory,
} from './safety.js';

export function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 3)}...`;
}

export function allConversationText(input: OrchestratorInput): string[] {
  return [
    input.userContent,
    ...input.history.map((message) => message.content),
    ...input.context.diagnosticFacts,
  ];
}

export function userTexts(input: Pick<OrchestratorInput, 'userContent' | 'history'>): string[] {
  // Only the current and prior USER turns are reports of real conditions.
  // Assistant history and diagnosticFacts are advisory model hypotheses.
  return [
    input.userContent,
    ...input.history.filter((message) => message.role === 'USER').map((message) => message.content),
  ];
}

// The restricted follow-up window for this turn (see safety.ts).
export function restrictionWindowInput(input: OrchestratorInput) {
  return {
    history: input.history,
    restrictionUserHistory: input.restrictionUserHistory,
    restrictionWindow: env.SAFETY_FOLLOW_UP_USER_TURNS,
  };
}

// CR-C: the appliance is known to be a microwave when the user says so (in
// this turn, the bounded history or the restriction window) or a proposed
// component names one. Its internal parts are then restricted.
export function isMicrowaveContext(input: OrchestratorInput, extra: ReadonlyArray<string | null | undefined> = []): boolean {
  return mentionsMicrowave([
    ...userTexts(input),
    ...(input.restrictionUserHistory ?? []),
    ...extra,
  ]);
}

export function isRestrictedForPurchase(input: OrchestratorInput, component: string): boolean {
  return (
    isRestrictedComponent(component, { microwave: isMicrowaveContext(input, [component]) }) ||
    mentionsRestrictedFamily(component, restrictedFollowUpFamiliesFromHistory(restrictionWindowInput(input)))
  );
}
