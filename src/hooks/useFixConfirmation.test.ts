import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useFixConfirmation } from '@/hooks/useFixConfirmation';
import { confirmationView } from '@/lib/diagnosis-completion';
import { confirmDiagnosisFix, getDiagnosisSession, sendDiagnosisMessage } from '@/lib/diagnosis-api';
import type { DiagnosisProgress } from '@/types/diagnosis';
import type { DiagnosisSession } from '@/types/home';

// No React renderer is installed, so the hooks the module uses are replaced by
// a minimal slot store; calling `render()` again is a re-render.
const react = vi.hoisted(() => ({ slots: [] as unknown[], cursor: 0, token: 'token-1' }));

vi.mock('react', () => {
  const slot = <T>(create: () => T): T => {
    const index = react.cursor++;
    if (!(index in react.slots)) react.slots[index] = create();
    return react.slots[index] as T;
  };
  return {
    useState: (initial: unknown) => {
      const held = slot(() => ({ value: initial }));
      return [held.value, (next: unknown) => (held.value = next)];
    },
    useRef: (initial: unknown) => slot(() => ({ current: initial })),
    useEffect: (effect: () => void) => effect(),
    useCallback: (callback: unknown) => callback,
  };
});
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ accessToken: react.token }) }));
vi.mock('@/lib/diagnosis-api', () => ({
  confirmDiagnosisFix: vi.fn(),
  getDiagnosisSession: vi.fn(),
  sendDiagnosisMessage: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ ApiError: class extends Error {} }));

const open = { status: 'OPEN' as const, verdict: null };
const completed = { id: 's1', status: 'COMPLETED', verdict: 'FIXED' } as DiagnosisSession;
const turn: DiagnosisProgress = {
  status: 'OPEN',
  verdict: null,
  outcome: 'READY_FOR_CONFIRMATION',
  fixChallenge: 'challenge-1',
  fixChallengeExpiresAt: new Date(Date.now() + 600_000).toISOString(),
};
const clear: DiagnosisProgress = { ...turn, resolution: 'USER_CONFIRMED' };

const onSession = vi.fn();
function render() {
  react.cursor = 0;
  // React is mocked above, so this plain call stands in for a component render.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useFixConfirmation('s1', onSession);
}

beforeEach(() => {
  react.slots = [];
  react.token = 'token-1';
  vi.resetAllMocks();
  vi.mocked(confirmDiagnosisFix).mockResolvedValue(completed);
});

describe('useFixConfirmation', () => {
  it('auto-confirms once, locking the composer until the server answers', async () => {
    let finish: (session: DiagnosisSession) => void = () => undefined;
    vi.mocked(confirmDiagnosisFix).mockReturnValue(new Promise((resolve) => (finish = resolve)));

    const pending = render().handle(clear, open);
    expect(confirmationView(render().state, open)).toEqual({ card: 'auto', composerLocked: true });
    expect(onSession).not.toHaveBeenCalled();
    await render().confirm();
    finish(completed);
    await pending;
    await render().handle(clear, open);

    expect(confirmDiagnosisFix).toHaveBeenCalledTimes(1);
    expect(confirmDiagnosisFix).toHaveBeenCalledWith('token-1', 's1', 'challenge-1');
    expect(onSession).toHaveBeenCalledWith(completed);
  });

  it('offers a card for an uncertain turn and "Not yet" sends nothing', async () => {
    await render().handle(turn, open);
    expect(confirmationView(render().state, open)).toEqual({ card: 'offer', composerLocked: false });

    render().dismiss();

    expect(confirmationView(render().state, open).card).toBeNull();
    expect(confirmDiagnosisFix).not.toHaveBeenCalled();
    expect(sendDiagnosisMessage).not.toHaveBeenCalled();
    expect(onSession).not.toHaveBeenCalled();
  });

  it('keeps the session open after a failure and retries with the latest token', async () => {
    vi.mocked(confirmDiagnosisFix).mockRejectedValueOnce(new Error('offline'));
    await render().handle(clear, open);
    expect(confirmationView(render().state, open)).toEqual({ card: 'failed', composerLocked: false });
    expect(onSession).not.toHaveBeenCalled();

    react.token = 'token-2';
    await render().confirm();

    expect(confirmDiagnosisFix).toHaveBeenLastCalledWith('token-2', 's1', 'challenge-1');
    expect(onSession).toHaveBeenCalledWith(completed);
    expect(getDiagnosisSession).not.toHaveBeenCalled();
  });

  it('shows nothing for a technician-required or completed session', async () => {
    await render().handle(clear, { status: 'OPEN', verdict: 'TECHNICIAN_REQUIRED' });

    expect(confirmDiagnosisFix).not.toHaveBeenCalled();
    expect(confirmationView({ status: 'offered', challengeId: 'c' }, completed).card).toBeNull();
  });
});
