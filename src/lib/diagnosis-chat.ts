// Pure chat logic for the diagnosis conversation. No react-native imports, so
// it runs under Vitest in plain Node. The chat only ever shows persisted
// messages from the backend; these helpers merge and interpret them.

import { formatSessionDate } from '@/lib/home-presentation';
import type { DiagnosisMessage } from '@/types/home';
import type {
  AssistantTurnDetails,
  DiagnosisOutcome,
  DiagnosisTurn,
  PartCandidate,
  PartCompatibility,
} from '@/types/diagnosis';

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
  const partsData = metadata.parts as Record<string, unknown> | undefined;
  const parts = Array.isArray(partsData?.candidates) ? partsData.candidates.flatMap(readPart) : [];
  const note = text(partsData?.note);
  return {
    outcome,
    // A safety response replaces troubleshooting; never show both. Parts the user
    // asked for stay: the backend decides which listings a safety answer carries.
    troubleshootingSteps: safety ? [] : steps,
    safety,
    ...(parts.length > 0 ? { parts, ...(note ? { partsNote: note } : {}) } : {}),
  };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readPart(value: unknown): PartCandidate[] {
  if (!value || typeof value !== 'object') return [];
  const part = value as Record<string, unknown>;
  const partName = text(part.partName);
  if (!partName) return [];
  const url = text(part.url);
  const compatibility = part.compatibility;
  return [
    {
      partName,
      sourceName: text(part.sourceName),
      // The link comes from web lookup: only ever open a web page.
      url: /^https?:\/\//i.test(url) ? url : null,
      compatibility: compatibility === 'VERIFIED' || compatibility === 'POSSIBLE_MATCH' ? compatibility : 'UNKNOWN',
      reason: text(part.reason),
      partNumber: text(part.partNumber) || null,
    },
  ];
}

/** Honest wording: anything the backend has not verified says so. */
export function compatibilityLabel(compatibility: PartCompatibility): string {
  switch (compatibility) {
    case 'VERIFIED':
      return 'Verified match';
    case 'POSSIBLE_MATCH':
      return 'Possible match · not verified';
    default:
      return 'Compatibility unknown';
  }
}

/** Consecutive messages from one sender share a single sender row. */
export function isGroupedWithPrevious(messages: readonly DiagnosisMessage[], index: number): boolean {
  return index > 0 && messages[index - 1]?.role === messages[index]?.role;
}

/** "Just now", "5 min ago", "2 hr ago", "Yesterday", then a short date. */
export function formatMessageTime(value: string, now: number): string {
  const date = new Date(value);
  const time = date.getTime();
  if (Number.isNaN(time)) return '';
  const minutes = Math.floor((now - time) / 60_000);
  // A server clock slightly ahead of the device must not read as the future.
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const today = new Date(now);
  if (date.toDateString() === today.toDateString()) return `${Math.floor(minutes / 60)} hr ago`;
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return formatSessionDate(value);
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
    case 'PHOTO_PREPARATION_FAILED':
      return 'That photo could not be prepared. Choose another one.';
    case 'OCR_STICKER_DISABLED':
      return 'Photo reading is not available right now. Type the model number instead.';
    case 'OCR_BUSY':
      return 'Photo reading is busy. Try again in a moment.';
    case 'SESSION_NOT_COMPLETABLE':
      return 'This diagnosis cannot be closed from here.';
    case 'SESSION_CONFLICT':
      return 'This conversation changed in the meantime. Try again.';
    case 'UNAUTHORIZED':
      return 'Your session has expired. Please sign in again.';
    default:
      if (status >= 500) return 'The assistant could not answer right now. Try again.';
      return 'Something went wrong. Try again.';
  }
}
