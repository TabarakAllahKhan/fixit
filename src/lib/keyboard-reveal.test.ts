import { describe, expect, it } from 'vitest';
import { revealOffset } from './keyboard-reveal';

const base = { scrollY: 0, fieldHeight: 54, areaTop: 100, keyboardTop: 500 };

describe('revealOffset', () => {
  it('does not move when the field and the space below it are visible', () => {
    expect(revealOffset({ ...base, fieldTop: 300 })).toBe(0);
  });

  it('scrolls just enough to clear the keyboard', () => {
    expect(revealOffset({ ...base, fieldTop: 420 })).toBe(70);
  });

  it('keeps the button above the keyboard on the last field', () => {
    // Password meter and button end 200 below the field top.
    expect(revealOffset({ ...base, fieldTop: 350, buttonBottom: 550 })).toBe(62);
  });

  it('scrolls back when the field is above the scroll area', () => {
    expect(revealOffset({ ...base, scrollY: 200, fieldTop: 90 })).toBe(150);
  });

  it('keeps the field on screen when space is very tight', () => {
    expect(revealOffset({ ...base, keyboardTop: 200, fieldTop: 180 })).toBe(40);
  });
});
