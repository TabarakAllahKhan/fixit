// Pure validation and error mapping for Change password. Mirrors the backend
// rules (8–72 characters, different from the current one). No react-native imports.
import { ApiError } from '@/lib/api';
import { getApiErrorMessage } from '@/lib/api-error';
import { validateSignupPassword } from '@/lib/auth-validation';

export interface PasswordErrors {
  current: string | null;
  next: string | null;
  form: string | null;
}

export const NO_PASSWORD_ERRORS: PasswordErrors = { current: null, next: null, form: null };

const SAME_PASSWORD = 'Choose a password different from your current one.';

export function validatePasswordChange(current: string, next: string): PasswordErrors {
  let currentError: string | null = null;
  if (!current) currentError = 'Enter your current password.';
  else if (current.length > 72) currentError = 'Password is too long.';

  let nextError = next ? validateSignupPassword(next) : 'Enter a new password.';
  if (!nextError && next === current) nextError = SAME_PASSWORD;

  return { current: currentError, next: nextError, form: null };
}

export function passwordChangeFailure(error: unknown): PasswordErrors {
  if (error instanceof ApiError) {
    // A 401 here means a wrong password, not an expired session.
    if (error.code === 'INVALID_CREDENTIALS') {
      return { ...NO_PASSWORD_ERRORS, current: 'Current password is incorrect.' };
    }
    if (error.code === 'PASSWORD_UNCHANGED') return { ...NO_PASSWORD_ERRORS, next: SAME_PASSWORD };
  }
  return {
    ...NO_PASSWORD_ERRORS,
    form: getApiErrorMessage(error, 'We could not update your password. Please try again.'),
  };
}
