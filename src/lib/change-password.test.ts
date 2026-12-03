import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api';
import { passwordChangeFailure, validatePasswordChange } from '@/lib/change-password';

describe('validatePasswordChange', () => {
  it('accepts a different password of 8 to 72 characters', () => {
    expect(validatePasswordChange('old-secret', 'new-secret')).toEqual({ current: null, next: null, form: null });
  });

  it('requires both fields', () => {
    const errors = validatePasswordChange('', '');
    expect(errors.current).toBeTruthy();
    expect(errors.next).toBeTruthy();
  });

  it('rejects short, long and unchanged new passwords', () => {
    expect(validatePasswordChange('old-secret', 'short').next).toMatch(/8/);
    expect(validatePasswordChange('old-secret', 'x'.repeat(73)).next).toMatch(/72/);
    expect(validatePasswordChange('same-secret', 'same-secret').next).toMatch(/different/);
  });
});

describe('passwordChangeFailure', () => {
  it('shows a wrong current password on that field, not as an expired session', () => {
    const errors = passwordChangeFailure(new ApiError(401, 'INVALID_CREDENTIALS', 'x'));
    expect(errors.current).toBe('Current password is incorrect.');
    expect(errors.form).toBeNull();
  });

  it('maps an unchanged password to the new field', () => {
    expect(passwordChangeFailure(new ApiError(400, 'PASSWORD_UNCHANGED', 'x')).next).toBeTruthy();
  });

  it('shows other failures on the form', () => {
    expect(passwordChangeFailure(new ApiError(0, 'NETWORK_ERROR', 'x')).form).toMatch(/connection/);
    expect(passwordChangeFailure(new Error('boom')).form).toMatch(/could not update/);
  });
});
