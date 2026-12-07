import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { getSessionState } from '@/lib/appliance-diagnoses';
import {
  completionAction,
  createFixConfirmation,
  latestChallenge,
  type FixConfirmationState,
} from '@/lib/diagnosis-completion';
import { getDiagnosisCardText } from '@/lib/home-presentation';
import type { DiagnosisProgress } from '@/types/diagnosis';
import type { DiagnosisMessage, DiagnosisSession } from '@/types/home';

vi.mock('@/lib/api', () => ({
  ApiError: class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
    ) {
      super(code);
    }
  },
}));

const future = new Date(Date.now() + 600_000).toISOString();

function progress(overrides: Partial<DiagnosisProgress> = {}): DiagnosisProgress {
  return {
    status: 'OPEN',
    verdict: null,
    outcome: 'READY_FOR_CONFIRMATION',
    fixChallenge: 'challenge-1',
    fixChallengeExpiresAt: future,
    ...overrides,
  };
}

const confirmed = progress({ resolution: 'USER_CONFIRMED' });
const open = { status: 'OPEN' as const, verdict: null };
const completed = { id: 's1', status: 'COMPLETED', verdict: 'FIXED' } as DiagnosisSession;
const apiError = (status: number, code: string) => new (ApiError as any)(status, code);

function setup(confirm = vi.fn().mockResolvedValue(completed)) {
  const states: FixConfirmationState[] = [];
  const refetch = vi.fn().mockResolvedValue(completed);
  const onSession = vi.fn();
  const controller = createFixConfirmation({ confirm, refetch, onSession, onState: (s) => states.push(s) });
  return { controller, confirm, refetch, onSession, last: () => states.at(-1) };
}

describe('completionAction', () => {
  it('auto-confirms only a confirmed resolution', () => {
    expect(completionAction(confirmed, open, Date.now())).toBe('AUTO_CONFIRM');
    expect(completionAction(progress(), open, Date.now())).toBe('OFFER_CONFIRM');
  });

  it('does nothing without a usable challenge or on a closed session', () => {
    expect(completionAction(progress({ fixChallenge: undefined }), open, Date.now())).toBeNull();
    expect(completionAction(progress({ fixChallengeExpiresAt: undefined }), open, Date.now())).toBeNull();
    expect(completionAction(confirmed, open, Date.parse(future))).toBeNull();
    expect(completionAction(confirmed, { status: 'COMPLETED', verdict: 'FIXED' }, Date.now())).toBeNull();
    expect(completionAction(confirmed, { status: 'OPEN', verdict: 'TECHNICIAN_REQUIRED' }, Date.now())).toBeNull();
  });
});

describe('latestChallenge', () => {
  const message = (role: string, value?: DiagnosisProgress) =>
    ({ role, metadata: value ? { progress: value } : null }) as unknown as DiagnosisMessage;

  it('reads only the last assistant turn and never auto-confirms it', () => {
    const found = latestChallenge([message('ASSISTANT', confirmed), message('USER')]);
    expect(found?.fixChallenge).toBe('challenge-1');
    expect(completionAction(found!, open, Date.now())).toBe('OFFER_CONFIRM');
    expect(
      latestChallenge([message('ASSISTANT', confirmed), message('ASSISTANT', progress({ fixChallenge: undefined }))]),
    ).toBeNull();
  });
});

describe('createFixConfirmation', () => {
  it('submits the issued challenge and applies the server session', async () => {
    const t = setup();
    await t.controller.handle(confirmed, open);
    expect(t.confirm).toHaveBeenCalledWith('challenge-1');
    expect(t.onSession).toHaveBeenCalledWith(completed);
    expect(t.last()).toEqual({ status: 'idle' });
  });

  it('waits for a tap on an ambiguous turn', async () => {
    const t = setup();
    await t.controller.handle(progress(), open);
    expect(t.confirm).not.toHaveBeenCalled();
    expect(t.last()).toEqual({ status: 'offered', challengeId: 'challenge-1' });
    await t.controller.confirm();
    expect(t.confirm).toHaveBeenCalledTimes(1);
  });

  it('sends one request for repeated taps and replayed turns', async () => {
    let finish: (session: DiagnosisSession) => void = () => undefined;
    const t = setup(vi.fn().mockReturnValue(new Promise<DiagnosisSession>((resolve) => (finish = resolve))));
    const first = t.controller.handle(confirmed, open);
    await t.controller.confirm();
    await t.controller.confirm();
    finish(completed);
    await first;
    await t.controller.handle(confirmed, open);
    expect(t.confirm).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['network', apiError(0, 'NETWORK_ERROR')],
    ['server', apiError(500, 'INTERNAL_ERROR')],
  ])('never reports success on a %s failure and retries the same challenge', async (_label, error) => {
    const t = setup(vi.fn().mockRejectedValueOnce(error).mockResolvedValue(completed));
    await t.controller.handle(confirmed, open);
    expect(t.onSession).not.toHaveBeenCalled();
    expect(t.last()).toEqual({ status: 'failed', challengeId: 'challenge-1' });
    await t.controller.confirm();
    expect(t.confirm).toHaveBeenLastCalledWith('challenge-1');
    expect(t.onSession).toHaveBeenCalledWith(completed);
  });

  it('drops a refused (invalid, expired or reused) challenge', async () => {
    const t = setup(vi.fn().mockRejectedValue(apiError(409, 'INVALID_FIX_CONFIRMATION')));
    await t.controller.handle(confirmed, open);
    await t.controller.confirm();
    expect(t.last()).toEqual({ status: 'invalid' });
    expect(t.confirm).toHaveBeenCalledTimes(1);
    expect(t.onSession).not.toHaveBeenCalled();
  });

  it('refetches a session that is already closed', async () => {
    const t = setup(vi.fn().mockRejectedValue(apiError(409, 'SESSION_CLOSED')));
    await t.controller.handle(confirmed, open);
    expect(t.refetch).toHaveBeenCalled();
    expect(t.onSession).toHaveBeenCalledWith(completed);
  });
});

describe('a server-completed session reads as completed everywhere', () => {
  it('covers chat, appliance screens and the Home and history cards', () => {
    expect(getSessionState(completed)).toBe('completed');
    expect(
      getDiagnosisCardText({ ...completed, symptom: 'x', errorCode: null, createdAt: future } as never).status,
    ).toBe('COMPLETED');
  });
});
