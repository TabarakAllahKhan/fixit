import { describe, expect, it } from 'vitest';
import {
  assistantDetails,
  chatErrorMessage,
  chatMessageError,
  mergeMessages,
  mergeTurn,
  needsInitialReply,
} from '@/lib/diagnosis-chat';
import type { DiagnosisMessage } from '@/types/home';
import type { DiagnosisTurn } from '@/types/diagnosis';

function message(id: string, role: 'USER' | 'ASSISTANT', createdAt: string, metadata?: unknown): DiagnosisMessage {
  return { id, sessionId: 's1', role, content: `${role} ${id}`, createdAt, ...(metadata ? { metadata } : {}) };
}

const initial = message('01', 'USER', '2026-11-29T00:00:00.000Z');
const reply = message('02', 'ASSISTANT', '2026-11-29T00:00:05.000Z', {
  progress: { status: 'OPEN', verdict: null, outcome: 'NEEDS_CLARIFICATION' },
  troubleshooting: { steps: ['Check the vents are clear.'], evidence: 'INSUFFICIENT' },
});

function turn(user: DiagnosisMessage, assistant: DiagnosisMessage): DiagnosisTurn {
  return { userMessage: user, assistantMessage: assistant, progress: { status: 'OPEN', verdict: null, outcome: 'NEEDS_CLARIFICATION' } };
}

describe('needsInitialReply', () => {
  it('is true only for a conversation holding just the initial USER message', () => {
    expect(needsInitialReply([initial])).toBe(true);
    expect(needsInitialReply([initial, reply])).toBe(false);
    expect(needsInitialReply([])).toBe(false);
    expect(needsInitialReply([reply])).toBe(false);
  });
});

describe('merging persisted messages', () => {
  it('does not duplicate the initial USER message when the first-reply turn returns it again', () => {
    const merged = mergeTurn([initial], turn(initial, reply));
    expect(merged.map((m) => m.id)).toEqual(['01', '02']);
  });

  it('is idempotent when the same turn arrives twice (retry, replayed requestId)', () => {
    const follow = message('03', 'USER', '2026-11-29T00:01:00.000Z');
    const answer = message('04', 'ASSISTANT', '2026-11-29T00:01:04.000Z');
    const once = mergeTurn([initial, reply], turn(follow, answer));
    const twice = mergeTurn(once, turn(follow, answer));
    expect(twice.map((m) => m.id)).toEqual(['01', '02', '03', '04']);
  });

  it('keeps backend order (createdAt, then id)', () => {
    const merged = mergeMessages([reply], [initial]);
    expect(merged.map((m) => m.id)).toEqual(['01', '02']);
  });
});

describe('assistantDetails', () => {
  it('reads outcome and troubleshooting steps from metadata', () => {
    expect(assistantDetails(reply)).toEqual({
      outcome: 'NEEDS_CLARIFICATION',
      troubleshootingSteps: ['Check the vents are clear.'],
      safety: false,
    });
  });

  it('never shows troubleshooting next to a safety response', () => {
    const safetyReply = message('05', 'ASSISTANT', '2026-11-29T00:02:00.000Z', {
      progress: { status: 'OPEN', verdict: 'TECHNICIAN_REQUIRED', outcome: 'TECHNICIAN_REQUIRED' },
      troubleshooting: { steps: ['Something'] },
      safety: { categories: ['GAS'] },
    });
    expect(assistantDetails(safetyReply)).toEqual({ outcome: 'TECHNICIAN_REQUIRED', troubleshootingSteps: [], safety: true });
  });

  it('ignores USER messages and malformed metadata', () => {
    expect(assistantDetails(initial).outcome).toBeNull();
    expect(assistantDetails(message('06', 'ASSISTANT', 'x', { progress: { outcome: 'MADE_UP' } })).outcome).toBeNull();
  });
});

describe('chat validation and errors', () => {
  it('requires a non-empty message within the backend limit', () => {
    expect(chatMessageError('   ')).toMatch(/Type/);
    expect(chatMessageError('a'.repeat(4001))).toMatch(/4000/);
    expect(chatMessageError(' ok ')).toBeNull();
  });

  it('maps AI and network failures to retryable plain messages', () => {
    expect(chatErrorMessage('AI_TIMEOUT', 504)).toMatch(/too long/);
    expect(chatErrorMessage('NETWORK_ERROR', 0)).toMatch(/connection/);
    expect(chatErrorMessage('AI_PROVIDER_UNAVAILABLE', 503)).toMatch(/could not answer/);
  });
});
