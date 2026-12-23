import { describe, expect, it } from 'vitest';
import {
  assistantDetails,
  chatErrorMessage,
  chatMessageError,
  compatibilityLabel,
  formatMessageTime,
  isGroupedWithPrevious,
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

describe('replacement parts', () => {
  const candidate = {
    partName: 'Drain pump',
    sourceName: 'Example Parts',
    url: 'https://example.com/pump',
    compatibility: 'POSSIBLE_MATCH',
    reason: 'Check your label.',
    partNumber: 'AB-1',
  };
  const withParts = (parts: unknown, extra: Record<string, unknown> = {}) =>
    assistantDetails(
      message('07', 'ASSISTANT', 'x', {
        progress: { status: 'OPEN', verdict: 'NEEDS_PART', outcome: 'NEEDS_PART' },
        parts,
        ...extra,
      }),
    );

  it('reads candidates and the backend note', () => {
    const details = withParts({ note: 'Unverified lookup.', candidates: [candidate] });
    expect(details.parts).toEqual([candidate]);
    expect(details.partsNote).toBe('Unverified lookup.');
  });

  it('drops non-web links and treats unrecognised compatibility as unknown', () => {
    const details = withParts({ note: '', candidates: [{ ...candidate, url: 'javascript:alert(1)', compatibility: 'SURE' }] });
    expect(details.parts?.[0]).toMatchObject({ url: null, compatibility: 'UNKNOWN' });
  });

  it('shows nothing for empty or malformed candidates', () => {
    expect(withParts({ note: 'none', candidates: [] }).parts).toBeUndefined();
    expect(withParts({ candidates: [null, { sourceName: 'x' }] }).parts).toBeUndefined();
  });

  it('keeps listings next to a safety response, without troubleshooting steps', () => {
    const details = withParts(
      { note: 'Unverified lookup.', candidates: [candidate] },
      { safety: { categories: ['ELECTRICAL'] }, troubleshooting: { steps: ['Open the unit'] } },
    );
    expect(details).toMatchObject({ safety: true, troubleshootingSteps: [], parts: [candidate] });
  });

  it('never calls an unverified part a match', () => {
    expect(compatibilityLabel('POSSIBLE_MATCH')).toMatch(/not verified/);
    expect(compatibilityLabel('UNKNOWN')).toMatch(/unknown/);
  });
});

describe('message grouping and time', () => {
  it('groups only consecutive messages from the same sender', () => {
    const list = [initial, reply, message('08', 'ASSISTANT', 'x')];
    expect([0, 1, 2].map((index) => isGroupedWithPrevious(list, index))).toEqual([false, false, true]);
  });

  it('formats relative times, clamping clock skew', () => {
    const now = new Date(2026, 11, 3, 15, 0, 0).getTime();
    const ago = (ms: number) => formatMessageTime(new Date(now - ms).toISOString(), now);
    expect(ago(-5000)).toBe('Just now');
    expect(ago(30_000)).toBe('Just now');
    expect(ago(6 * 60_000)).toBe('6 min ago');
    expect(ago(3 * 3_600_000)).toBe('3 hr ago');
    expect(ago(20 * 3_600_000)).toBe('Yesterday');
    expect(ago(72 * 3_600_000)).not.toMatch(/ago|Yesterday|Just/);
    expect(formatMessageTime('not a date', now)).toBe('');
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
