import { describe, expect, it } from 'vitest';
import { passwordDensity } from '@/lib/password-layout';

const space = {
  height: 812,
  insetTop: 47,
  insetBottom: 34,
  currentError: false,
  nextError: false,
  formError: false,
};

describe('passwordDensity', () => {
  it('is full before the screen is measured', () => {
    expect(passwordDensity({ ...space, height: 0 })).toBe('full');
  });

  it('keeps the whole design on a 375 x 812 screen', () => {
    expect(passwordDensity(space)).toBe('full');
  });

  it('shrinks the header when errors need the room', () => {
    expect(passwordDensity({ ...space, currentError: true })).toBe('medium');
    expect(passwordDensity({ ...space, formError: true })).toBe('compact');
  });

  it('keeps the whole design when the new password error replaces the meter', () => {
    expect(passwordDensity({ ...space, currentError: true, nextError: true })).toBe('full');
  });

  it('drops the ring on short screens and when the keyboard is open', () => {
    expect(passwordDensity({ ...space, height: 640, insetBottom: 16 })).toBe('compact');
    expect(passwordDensity({ ...space, height: 476, insetBottom: 12 })).toBe('tight');
  });
});
