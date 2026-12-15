import { useEffect, useRef, useState } from 'react';
import { requestPasswordReset, resetPassword, verifyResetCode } from '@/lib/auth-api';
import { normalizeEmail, validateEmail } from '@/lib/auth-validation';
import {
  CODE_LENGTH,
  INVALID_CODE_MESSAGE,
  RESEND_SECONDS,
  UNAVAILABLE_MESSAGE,
  resetFailure,
  sanitizeResetCode,
  validateNewPassword,
  validatePasswordConfirmation,
  type ResetStep,
} from '@/lib/password-reset';

export type ResetPending = 'send' | 'resend' | 'verify' | 'reset';

/**
 * Forgot password flow state. Email, code and passwords live only here, in
 * memory: never in route params, storage or logs. Nothing is sent without an
 * explicit action. After a successful reset, `signIn` (when given) logs the
 * user in with the new password so they land on Home, not on Login.
 */
export function useForgotPasswordForm(
  signIn?: (input: { email: string; password: string }) => Promise<unknown>,
) {
  const [step, setStep] = useState<ResetStep>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmationError, setConfirmationError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [pending, setPending] = useState<ResetPending | null>(null);
  const [resent, setResent] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(0);

  /** A code the server already accepted, so going back does not spend a check. */
  const verifiedCodeRef = useRef<string | null>(null);
  /** Id of the request in flight (0 = none). A reply with another id is dropped. */
  const activeRef = useRef(0);
  const sequenceRef = useRef(0);
  const pendingRef = useRef<ResetPending | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // A deadline rather than a decrementing counter, so time spent in the
  // background still counts.
  useEffect(() => {
    if (!resendAt) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= resendAt) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendAt]);

  const resendSeconds = Math.max(0, Math.ceil((resendAt - now) / 1000));

  function startResendCountdown() {
    const current = Date.now();
    setNow(current);
    setResendAt(current + RESEND_SECONDS * 1000);
  }

  function clearErrors() {
    setEmailError(null);
    setPasswordError(null);
    setConfirmationError(null);
    setFormError(null);
    setUnavailable(false);
  }

  /** Runs one request at a time and ignores replies the user has moved away from. */
  async function run(
    kind: ResetPending,
    request: () => Promise<unknown>,
    onSuccess: () => void,
  ): Promise<void> {
    if (activeRef.current) return;
    const id = ++sequenceRef.current;
    activeRef.current = id;
    pendingRef.current = kind;
    setPending(kind);
    clearErrors();

    let failure: { error: unknown } | null = null;
    try {
      await request();
    } catch (error) {
      failure = { error };
    }

    if (!mountedRef.current || activeRef.current !== id) return;
    activeRef.current = 0;
    pendingRef.current = null;
    setPending(null);

    if (!failure) {
      onSuccess();
      return;
    }

    const result = resetFailure(failure.error, step, kind === 'resend');
    if (result.kind === 'unavailable') {
      setStep('email');
      setUnavailable(true);
      setFormError(UNAVAILABLE_MESSAGE);
    } else if (result.kind === 'invalid-code') {
      verifiedCodeRef.current = null;
      setStep('code');
      setFormError(INVALID_CODE_MESSAGE);
    } else {
      setFormError(result.message);
    }
  }

  function discardRequest() {
    activeRef.current = 0;
    pendingRef.current = null;
    setPending(null);
  }

  async function sendCode() {
    const error = validateEmail(email);
    if (error) {
      setEmailError(error);
      return;
    }
    const address = normalizeEmail(email);
    await run('send', () => requestPasswordReset(address), () => {
      verifiedCodeRef.current = null;
      setCode('');
      setResent(false);
      setStep('code');
      startResendCountdown();
    });
  }

  async function resendCode() {
    if (activeRef.current || resendSeconds > 0) return;
    setResent(false);
    await run('resend', () => requestPasswordReset(normalizeEmail(email)), () => {
      // A new code replaces the old one, so whatever was typed is cleared. A
      // failed resend keeps it: the previous code still works.
      verifiedCodeRef.current = null;
      setCode('');
      setResent(true);
      startResendCountdown();
    });
  }

  async function submitCode() {
    if (code.length !== CODE_LENGTH || activeRef.current) return;
    if (verifiedCodeRef.current === code) {
      clearErrors();
      setStep('password');
      return;
    }
    await run('verify', () => verifyResetCode(normalizeEmail(email), code), () => {
      verifiedCodeRef.current = code;
      setStep('password');
    });
  }

  async function submitPassword() {
    if (activeRef.current) return;
    const nextPasswordError = validateNewPassword(password);
    const nextConfirmationError = validatePasswordConfirmation(password, confirmation);
    setPasswordError(nextPasswordError);
    setConfirmationError(nextConfirmationError);
    if (nextPasswordError || nextConfirmationError) return;

    const address = normalizeEmail(email);
    const newPassword = password;
    let signedIn = false;
    await run(
      'reset',
      async () => {
        await resetPassword(address, code, newPassword);
        // The reset itself returns no tokens, so log in with the new password.
        // If that fails the password is still changed: fall back to the Done step.
        if (signIn) {
          try {
            await signIn({ email: address, password: newPassword });
            signedIn = true;
          } catch {
            signedIn = false;
          }
        }
      },
      () => {
        verifiedCodeRef.current = null;
        setCode('');
        setPassword('');
        setConfirmation('');
        // Once signed in, the protected routes take the user to Home.
        if (!signedIn) setStep('done');
      },
    );
  }

  /**
   * One step back. Returns false when there is no earlier step, so the screen
   * leaves for Login. A running reset cannot be abandoned: it may already have
   * changed the password.
   */
  function goBack(): boolean {
    if (pendingRef.current === 'reset') return true;
    if (step === 'email' || step === 'done') return false;
    discardRequest();
    clearErrors();
    setStep(step === 'password' ? 'code' : 'email');
    return true;
  }

  function onEmailChange(value: string) {
    // A code belongs to one address.
    if (normalizeEmail(value) !== normalizeEmail(email)) {
      verifiedCodeRef.current = null;
      setCode('');
    }
    setEmail(value);
    setEmailError(null);
    setFormError(null);
    setUnavailable(false);
  }

  function onCodeChange(value: string) {
    setCode(sanitizeResetCode(value, code));
    setFormError(null);
  }

  function onPasswordChange(value: string) {
    setPassword(value);
    setPasswordError(null);
    setFormError(null);
  }

  function onConfirmationChange(value: string) {
    setConfirmation(value);
    setConfirmationError(null);
    setFormError(null);
  }

  return {
    step,
    email,
    code,
    password,
    confirmation,
    emailError,
    passwordError,
    confirmationError,
    formError,
    unavailable,
    pending,
    resent,
    resendSeconds,
    canContinue: code.length === CODE_LENGTH && !pending,
    canResend: resendSeconds === 0 && !pending,
    onEmailChange,
    onCodeChange,
    onPasswordChange,
    onConfirmationChange,
    sendCode,
    resendCode,
    submitCode,
    submitPassword,
    goBack,
  };
}

export type ForgotPasswordForm = ReturnType<typeof useForgotPasswordForm>;
