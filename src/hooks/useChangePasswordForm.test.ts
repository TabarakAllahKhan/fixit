import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChangePasswordForm } from '@/hooks/useChangePasswordForm';
import { changePassword } from '@/lib/account-api';

// No React renderer is installed, so the hooks are replaced by a minimal slot
// store; calling `render()` again is a re-render.
const react = vi.hoisted(() => ({ slots: [] as unknown[], cursor: 0 }));
const signOut = vi.hoisted(() => vi.fn());

vi.mock('react', () => {
  const slot = <T>(create: () => T): T => {
    const index = react.cursor++;
    if (!(index in react.slots)) react.slots[index] = create();
    return react.slots[index] as T;
  };
  return {
    useState: (initial: unknown) => {
      const held = slot(() => ({ value: initial }));
      const set = (next: unknown) =>
        (held.value = typeof next === 'function' ? (next as (value: unknown) => unknown)(held.value) : next);
      return [held.value, set];
    },
    useRef: (initial: unknown) => slot(() => ({ current: initial })),
    useCallback: (callback: unknown) => callback,
  };
});
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ accessToken: 'token', signOut }) }));
vi.mock('@/lib/account-api', () => ({ changePassword: vi.fn() }));
vi.mock('@/lib/change-password', () => ({
  NO_PASSWORD_ERRORS: { current: null, next: null, form: null },
  validatePasswordChange: () => ({ current: null, next: null, form: null }),
  passwordChangeFailure: () => ({ current: 'Current password is incorrect.', next: null, form: null }),
}));

function render() {
  react.cursor = 0;
  // React is mocked above, so this plain call stands in for a component render.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useChangePasswordForm();
}

beforeEach(() => {
  react.slots = [];
  vi.useFakeTimers();
  vi.mocked(changePassword).mockReset();
  signOut.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useChangePasswordForm hand-off', () => {
  it('shows the hand-off, then signs out', async () => {
    const pending = render().submit();
    await vi.advanceTimersByTimeAsync(0);
    expect(render().done).toBe(true);
    expect(signOut).not.toHaveBeenCalled();

    await vi.runAllTimersAsync();
    await pending;
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('ignores a second submit during the hand-off', async () => {
    const pending = render().submit();
    await vi.advanceTimersByTimeAsync(0);
    await render().submit();
    await vi.runAllTimersAsync();
    await pending;
    expect(changePassword).toHaveBeenCalledTimes(1);
  });

  it('stays on the form when the change fails', async () => {
    vi.mocked(changePassword).mockRejectedValue(new Error('nope'));
    await render().submit();
    expect(render().done).toBe(false);
    expect(render().submitting).toBe(false);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('returns to the form with a message when sign-out fails', async () => {
    signOut.mockRejectedValue(new Error('storage'));
    const pending = render().submit();
    await vi.runAllTimersAsync();
    await pending;
    expect(render().done).toBe(false);
    expect(render().errors.form).toBe('Your password was changed. Close the app and sign in with the new one.');
  });
});
