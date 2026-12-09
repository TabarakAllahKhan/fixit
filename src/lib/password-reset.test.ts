import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import {
  formatCountdown,
  resetFailure,
  sanitizeResetCode,
  validateNewPassword,
  validatePasswordConfirmation,
} from '@/lib/password-reset';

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

const apiError = (status: number, code: string, message = 'server text') =>
  new ApiError(status, code, message);

describe('password reset rules', () => {
  it('keeps six digits, including leading zeros, from typed or pasted text', () => {
    expect(sanitizeResetCode('012345')).toBe('012345');
    expect(sanitizeResetCode(' 482 913 ')).toBe('482913');
    expect(sanitizeResetCode('482-9137')).toBe('482913');
    expect(sanitizeResetCode('ab1c2')).toBe('12');
    // Pasting a whole code after existing digits replaces them.
    expect(sanitizeResetCode('111111482913', '111111')).toBe('482913');
    expect(sanitizeResetCode('12482913', '12')).toBe('482913');
    // A seventh typed digit is ignored.
    expect(sanitizeResetCode('1234567', '123456')).toBe('123456');
  });

  it('requires 8–72 characters and a matching confirmation', () => {
    expect(validateNewPassword('')).toBe('Enter a new password.');
    expect(validateNewPassword('a'.repeat(7))).toBe('Use at least 8 characters.');
    expect(validateNewPassword('a'.repeat(8))).toBeNull();
    expect(validateNewPassword('a'.repeat(72))).toBeNull();
    expect(validateNewPassword('a'.repeat(73))).toBe('Use 72 characters or fewer.');
    expect(validatePasswordConfirmation('password1', '')).toBe('Re-enter your new password.');
    expect(validatePasswordConfirmation('password1', 'password2')).toBe("Passwords don't match.");
    expect(validatePasswordConfirmation('password1', 'password1')).toBeNull();
  });

  it('maps server failures without exposing which case applies', () => {
    expect(resetFailure(apiError(400, 'INVALID_RESET_CODE'), 'code')).toEqual({ kind: 'invalid-code' });
    expect(resetFailure(apiError(503, 'PASSWORD_RESET_UNAVAILABLE'), 'password')).toEqual({
      kind: 'unavailable',
    });
    expect(resetFailure(apiError(429, 'RATE_LIMITED'), 'email')).toEqual({
      kind: 'message',
      message: 'Too many requests. Please try again later.',
    });
    expect(resetFailure(apiError(429, 'RATE_LIMITED'), 'code')).toEqual({
      kind: 'message',
      message: 'Too many attempts. Please try again later.',
    });
    expect(resetFailure(apiError(0, 'NETWORK_ERROR', 'Offline.'), 'email')).toEqual({
      kind: 'message',
      message: 'Offline.',
    });
    const generic = { kind: 'message', message: 'Something went wrong. Please try again.' };
    expect(resetFailure(apiError(500, 'INTERNAL_ERROR'), 'email')).toEqual(generic);
    expect(resetFailure(new Error('boom'), 'email')).toEqual(generic);
  });

  it('formats the resend countdown', () => {
    expect(formatCountdown(60)).toBe('1:00');
    expect(formatCountdown(42)).toBe('0:42');
    expect(formatCountdown(-1)).toBe('0:00');
  });
});
