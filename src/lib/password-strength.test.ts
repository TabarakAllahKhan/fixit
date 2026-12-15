import { describe, expect, it } from 'vitest';
import { validateSignupPassword } from './auth-validation';
import { passwordStrength } from './password-strength';

describe('passwordStrength', () => {
  it.each([
    [0, 0, 'Too short'],
    [1, 1, 'Too short'],
    [7, 1, 'Too short'],
    [8, 2, 'Okay'],
    [12, 3, 'Good'],
    [16, 4, 'Strong'],
    [72, 4, 'Strong'],
  ])('rates %i characters as %i segments, %s', (length, segments, label) => {
    expect(passwordStrength('a'.repeat(length))).toMatchObject({ segments, label });
  });

  it('agrees with the sign-up rule', () => {
    for (const length of [0, 7, 8, 72, 73]) {
      const password = 'a'.repeat(length);
      expect(passwordStrength(password).lengthOk).toBe(validateSignupPassword(password) === null);
    }
  });
});
