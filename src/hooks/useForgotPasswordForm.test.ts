import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useForgotPasswordForm } from '@/hooks/useForgotPasswordForm';
import { ApiError } from '@/lib/api';
import { requestPasswordReset, resetPassword, verifyResetCode } from '@/lib/auth-api';

// No React renderer is installed, so the hooks the module uses are replaced by
// a minimal slot store; calling `render()` again is a re-render. Effects run
// when their dependencies change, and `unmount()` runs their cleanups.
const react = vi.hoisted(() => ({
  slots: [] as unknown[],
  cursor: 0,
  effects: [] as { deps: unknown[]; cleanup?: () => void }[],
}));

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
    useEffect: (effect: () => (() => void) | undefined, deps: unknown[]) => {
      const index = react.cursor++;
      const previous = react.effects[index];
      if (previous && previous.deps.every((value, i) => Object.is(value, deps[i]))) return;
      previous?.cleanup?.();
      react.effects[index] = { deps, cleanup: effect() };
    },
  };
});
vi.mock('@/lib/auth-api', () => ({
  requestPasswordReset: vi.fn(),
  verifyResetCode: vi.fn(),
  resetPassword: vi.fn(),
}));
vi.mock('@/lib/api', () => ({
  ApiError: class extends Error {
    constructor(
      readonly status: number,
      readonly code: string,
      message: string,
    ) {
      super(message);
    }
  },
}));

let signInMock: ((input: { email: string; password: string }) => Promise<unknown>) | undefined;

function render() {
  react.cursor = 0;
  // React is mocked above, so this plain call stands in for a component render.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useForgotPasswordForm(signInMock);
}

function unmount() {
  react.effects.forEach((effect) => effect?.cleanup?.());
}

const ok = { message: 'ok' };
const invalidCode = () => new ApiError(400, 'INVALID_RESET_CODE', 'The code is invalid or has expired');

function deferred() {
  let resolve: (value: { message: string }) => void = () => undefined;
  const promise = new Promise<{ message: string }>((done) => (resolve = done));
  return { promise, resolve };
}

async function reachCodeStep() {
  render().onEmailChange('  Alex@Example.com ');
  await render().sendCode();
}

async function reachPasswordStep() {
  await reachCodeStep();
  render().onCodeChange('012345');
  await render().submitCode();
}

function typePasswords(password = 'new-password', confirmation = password) {
  render().onPasswordChange(password);
  render().onConfirmationChange(confirmation);
}

beforeEach(() => {
  vi.useFakeTimers();
  react.slots = [];
  react.effects = [];
  vi.resetAllMocks();
  signInMock = undefined;
  vi.mocked(requestPasswordReset).mockResolvedValue(ok);
  vi.mocked(verifyResetCode).mockResolvedValue(ok);
  vi.mocked(resetPassword).mockResolvedValue(ok);
});

afterEach(() => {
  unmount();
  vi.useRealTimers();
});

describe('useForgotPasswordForm', () => {
  it('validates the email before sending anything', async () => {
    render().onEmailChange('alex@');
    await render().sendCode();

    expect(render().emailError).toBe('Enter a valid email address.');
    expect(render().step).toBe('email');
    expect(requestPasswordReset).not.toHaveBeenCalled();
  });

  it('runs email → code → password → done with the normalised email', async () => {
    await reachPasswordStep();
    typePasswords();
    await render().submitPassword();

    expect(requestPasswordReset).toHaveBeenCalledWith('alex@example.com');
    expect(verifyResetCode).toHaveBeenCalledWith('alex@example.com', '012345');
    expect(resetPassword).toHaveBeenCalledWith('alex@example.com', '012345', 'new-password');
    expect(render()).toMatchObject({ step: 'done', code: '', password: '', confirmation: '' });
    expect(render().goBack()).toBe(false);
  });

  it('signs in with the new password after a reset so the user lands on Home', async () => {
    const signIn = vi.fn().mockResolvedValue({});
    signInMock = signIn;
    await reachPasswordStep();
    typePasswords();
    await render().submitPassword();

    expect(signIn).toHaveBeenCalledWith({ email: 'alex@example.com', password: 'new-password' });
    expect(render().step).not.toBe('done');
    expect(render()).toMatchObject({ code: '', password: '', confirmation: '', pending: null });
  });

  it('falls back to the Done step when the automatic sign-in fails', async () => {
    signInMock = vi.fn().mockRejectedValue(new Error('offline'));
    await reachPasswordStep();
    typePasswords();
    await render().submitPassword();

    expect(render().step).toBe('done');
    expect(render().formError).toBeNull();
  });

  it('never submits a code on its own and needs all six digits', async () => {
    await reachCodeStep();
    render().onCodeChange('12345');
    expect(render().canContinue).toBe(false);
    await render().submitCode();

    render().onCodeChange('123 456');
    expect(render()).toMatchObject({ code: '123456', canContinue: true });
    expect(verifyResetCode).not.toHaveBeenCalled();
  });

  it('ignores a second submit while a request is running', async () => {
    const reply = deferred();
    vi.mocked(requestPasswordReset).mockReturnValue(reply.promise);
    render().onEmailChange('alex@example.com');

    const first = render().sendCode();
    expect(render().pending).toBe('send');
    await render().sendCode();
    reply.resolve(ok);
    await first;

    expect(requestPasswordReset).toHaveBeenCalledTimes(1);
    expect(render().pending).toBeNull();
  });

  it('shows the invalid-code message and keeps the digits', async () => {
    vi.mocked(verifyResetCode).mockRejectedValue(invalidCode());
    await reachPasswordStep();

    expect(render()).toMatchObject({
      step: 'code',
      code: '012345',
      formError: "That code didn't work. Try again or request a new one.",
    });
  });

  it('returns to the code step when reset rejects a verified code, then checks it again', async () => {
    vi.mocked(resetPassword).mockRejectedValue(invalidCode());
    await reachPasswordStep();
    typePasswords();
    await render().submitPassword();

    expect(render()).toMatchObject({
      step: 'code',
      formError: "That code didn't work. Try again or request a new one.",
    });
    await render().submitCode();
    expect(verifyResetCode).toHaveBeenCalledTimes(2);
  });

  it('goes back one step at a time without checking an unchanged code again', async () => {
    await reachPasswordStep();

    expect(render().goBack()).toBe(true);
    expect(render()).toMatchObject({ step: 'code', code: '012345' });
    await render().submitCode();
    expect(render().step).toBe('password');
    expect(verifyResetCode).toHaveBeenCalledTimes(1);

    render().goBack();
    render().goBack();
    expect(render()).toMatchObject({ step: 'email', email: '  Alex@Example.com ' });
    expect(render().goBack()).toBe(false);
  });

  it('drops the code when the email changes', async () => {
    await reachPasswordStep();
    render().goBack();
    render().goBack();
    render().onEmailChange('sam@example.com');

    expect(render().code).toBe('');
  });

  it('does not send a mismatched password', async () => {
    await reachPasswordStep();
    typePasswords('new-password', 'other-password');
    await render().submitPassword();

    expect(render().confirmationError).toBe("Passwords don't match.");
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('allows a resend only after 60 seconds, clearing the typed code', async () => {
    await reachCodeStep();
    render().onCodeChange('111');
    expect(render()).toMatchObject({ resendSeconds: 60, canResend: false });
    await render().resendCode();
    expect(requestPasswordReset).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60_000);
    expect(render()).toMatchObject({ resendSeconds: 0, canResend: true });
    await render().resendCode();
    // The first render schedules the new countdown.
    render();

    expect(requestPasswordReset).toHaveBeenCalledTimes(2);
    expect(render()).toMatchObject({ code: '', resent: true, resendSeconds: 60 });
  });

  it('reports a rate-limited resend, keeping the code and not restarting the countdown', async () => {
    await reachCodeStep();
    render().onCodeChange('012345');
    vi.advanceTimersByTime(60_000);
    vi.mocked(requestPasswordReset).mockRejectedValue(new ApiError(429, 'RATE_LIMITED', 'slow down'));
    await render().resendCode();

    expect(render()).toMatchObject({
      formError: "You've requested too many codes. Use your last code or try again later.",
      code: '012345',
      canContinue: true,
      resent: false,
      resendSeconds: 0,
    });
  });

  it('shows the unavailable state from any step', async () => {
    await reachPasswordStep();
    typePasswords();
    vi.mocked(resetPassword).mockRejectedValue(
      new ApiError(503, 'PASSWORD_RESET_UNAVAILABLE', 'unavailable'),
    );
    await render().submitPassword();

    expect(render()).toMatchObject({ step: 'email', unavailable: true });
  });

  it('drops a reply the user has backed away from', async () => {
    await reachCodeStep();
    const reply = deferred();
    vi.mocked(verifyResetCode).mockReturnValue(reply.promise);
    render().onCodeChange('123456');

    const checking = render().submitCode();
    render().goBack();
    reply.resolve(ok);
    await checking;

    expect(render()).toMatchObject({ step: 'email', pending: null });
  });

  it('keeps the password step while the reset is running', async () => {
    await reachPasswordStep();
    const reply = deferred();
    vi.mocked(resetPassword).mockReturnValue(reply.promise);
    typePasswords();

    const resetting = render().submitPassword();
    expect(render().goBack()).toBe(true);
    expect(render().step).toBe('password');
    reply.resolve(ok);
    await resetting;

    expect(render().step).toBe('done');
  });

  it('applies nothing after the screen unmounts', async () => {
    const reply = deferred();
    vi.mocked(requestPasswordReset).mockReturnValue(reply.promise);
    render().onEmailChange('alex@example.com');

    const sending = render().sendCode();
    unmount();
    reply.resolve(ok);
    await sending;

    expect(render().step).toBe('email');
  });
});
