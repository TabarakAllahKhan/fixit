// Pure rules, copy and error mapping for Forgot password (Penpot "Forgot —
// 05 Flow & behaviour spec"). No react-native imports.
import { ApiError } from '@/lib/api';
import { validateSignupPassword } from '@/lib/auth-validation';

export const CODE_LENGTH = 6;
export const RESEND_SECONDS = 60;

export type ResetStep = 'email' | 'code' | 'password' | 'done';

export const INVALID_CODE_MESSAGE = "That code didn't work. Try again or request a new one.";
export const UNAVAILABLE_MESSAGE = "Password reset isn't available right now. Please try again later.";
export const RESEND_LIMIT_MESSAGE =
  "You've requested too many codes. Use your last code or try again later.";
const GENERIC_MESSAGE = 'Something went wrong. Please try again.';

export type ResetFailure =
  | { kind: 'invalid-code' }
  | { kind: 'unavailable' }
  | { kind: 'message'; message: string };

/**
 * Keeps digits only, so a pasted "482 913" or "482-913" fills all the boxes. A
 * whole code pasted after what is already there replaces it.
 */
export function sanitizeResetCode(value: string, previous = ''): string {
  const digits = value.replace(/\D/g, '');
  const pastedAfter =
    previous !== '' && digits.startsWith(previous) && digits.length - previous.length >= CODE_LENGTH;
  return (pastedAfter ? digits.slice(previous.length) : digits).slice(0, CODE_LENGTH);
}

export function validateNewPassword(value: string): string | null {
  return value ? validateSignupPassword(value) : 'Enter a new password.';
}

/** The confirmation is checked in the app only; the server never receives it. */
export function validatePasswordConfirmation(password: string, confirmation: string): string | null {
  if (!confirmation) return 'Re-enter your new password.';
  return confirmation === password ? null : "Passwords don't match.";
}

/** `step` and `resending` only change the rate-limit wording. No message says whether an account exists. */
export function resetFailure(error: unknown, step: ResetStep, resending = false): ResetFailure {
  if (!(error instanceof ApiError)) return { kind: 'message', message: GENERIC_MESSAGE };

  switch (error.code) {
    case 'INVALID_RESET_CODE':
      return { kind: 'invalid-code' };
    case 'PASSWORD_RESET_UNAVAILABLE':
      return { kind: 'unavailable' };
    case 'RATE_LIMITED':
      // The window can be up to an hour, so no timer is promised.
      if (resending) return { kind: 'message', message: RESEND_LIMIT_MESSAGE };
      return {
        kind: 'message',
        message:
          step === 'email'
            ? 'Too many requests. Please try again later.'
            : 'Too many attempts. Please try again later.',
      };
    // These are written by the API client for the user.
    case 'NETWORK_ERROR':
    case 'API_NOT_CONFIGURED':
    case 'REQUEST_NOT_SENT':
      return { kind: 'message', message: error.message };
    default:
      return { kind: 'message', message: GENERIC_MESSAGE };
  }
}

/** 42 → "0:42". */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
