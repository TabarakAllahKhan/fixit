// Pure chat logic for the diagnosis conversation. No react-native imports, so
// it runs under Vitest in plain Node. The chat only ever shows persisted
// messages from the backend; these helpers merge and interpret them.

import type { DiagnosisMessage } from '@/types/home';
import type { AssistantTurnDetails, DiagnosisOutcome, DiagnosisTurn } from '@/types/diagnosis';

/** Mirrors the backend content limit for POST /diagnosis/:id/messages. */
export const MAX_CHAT_MESSAGE_LENGTH = 4000;

const OUTCOMES: readonly DiagnosisOutcome[] = [
  'NEEDS_CLARIFICATION',
  'NEEDS_MODEL_NUMBER',
  'READY_FOR_CONFIRMATION',
  'FIXED',
  'NEEDS_PART',
  'TECHNICIAN_REQUIRED',
  'UNRESOLVED',
];

function byTime(a: DiagnosisMessage, b: DiagnosisMessage): number {
  // Matches the backend order: createdAt ASC, id ASC (UUID v7 ids sort by time).
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Adds persisted messages, ignoring any already shown (no duplicates by id). */
export function mergeMessages(
  current: readonly DiagnosisMessage[],
  incoming: readonly DiagnosisMessage[],
): DiagnosisMessage[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(byTime);
}

export function mergeTurn(current: readonly DiagnosisMessage[], turn: DiagnosisTurn): DiagnosisMessage[] {
  return mergeMessages(current, [turn.userMessage, turn.assistantMessage]);
}

/**
 * The conversation still waits for its first AI reply: it holds only the
 * initial USER message written by POST /diagnosis. The backend makes the
 * final decision; this only decides whether to ask.
 */
export function needsInitialReply(messages: readonly DiagnosisMessage[]): boolean {
  return messages.length === 1 && messages[0]!.role === 'USER';
}

/** Reads the display-relevant parts of assistant metadata defensively. */
export function assistantDetails(message: DiagnosisMessage): AssistantTurnDetails {
  const empty: AssistantTurnDetails = { outcome: null, troubleshootingSteps: [], safety: false };
  if (message.role !== 'ASSISTANT' || !message.metadata || typeof message.metadata !== 'object') return empty;
  const metadata = message.metadata as Record<string, unknown>;

  const progress = metadata.progress as Record<string, unknown> | undefined;
  const outcome =
    progress && OUTCOMES.includes(progress.outcome as DiagnosisOutcome) ? (progress.outcome as DiagnosisOutcome) : null;

  const troubleshooting = metadata.troubleshooting as Record<string, unknown> | undefined;
  const steps = Array.isArray(troubleshooting?.steps)
    ? troubleshooting.steps.filter((step): step is string => typeof step === 'string' && step.trim().length > 0)
    : [];

  const safety = Boolean(metadata.safety && typeof metadata.safety === 'object');
  // A safety response replaces troubleshooting; never show both.
  return { outcome, troubleshootingSteps: safety ? [] : steps, safety };
}

/** Short, plain-language label for the conversation's current stage. */
export function outcomeLabel(outcome: DiagnosisOutcome | null): string | null {
  switch (outcome) {
    case 'NEEDS_CLARIFICATION':
      return 'Gathering details';
    case 'NEEDS_MODEL_NUMBER':
      return 'Model number needed';
    case 'READY_FOR_CONFIRMATION':
      return 'Check if it is fixed';
    case 'FIXED':
      return 'Fixed';
    case 'NEEDS_PART':
      return 'A part may be needed';
    case 'TECHNICIAN_REQUIRED':
      return 'Technician recommended';
    case 'UNRESOLVED':
      return 'Not resolved';
    default:
      return null;
  }
}

/** Validates a chat message before sending. Returns an error message or null. */
export function chatMessageError(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return 'Type a message first.';
  if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
    return `Messages must be ${MAX_CHAT_MESSAGE_LENGTH} characters or fewer.`;
  }
  return null;
}

/** User-facing text for a failed first reply or message turn. */
export function chatErrorMessage(code: string, status: number): string {
  switch (code) {
    case 'NETWORK_ERROR':
      return 'We could not reach Fix-It. Check your connection and try again.';
    case 'RATE_LIMITED':
    case 'AI_RATE_LIMITED':
      return 'Too many requests right now. Wait a moment and try again.';
    case 'AI_TIMEOUT':
      return 'The assistant took too long to answer. Try again.';
    case 'AI_NOT_CONFIGURED':
      return 'The assistant is not available right now. Please try again later.';
    case 'SESSION_CLOSED':
      return 'This diagnosis is closed.';
    case 'SESSION_CONFLICT':
      return 'This conversation changed in the meantime. Try again.';
    case 'UNAUTHORIZED':
      return 'Your session has expired. Please sign in again.';
    default:
      if (status >= 500) return 'The assistant could not answer right now. Try again.';
      return 'Something went wrong. Try again.';
  }
}
