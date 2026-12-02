import { describe, expect, it } from 'vitest';
import { COMPACT_MAX_HEIGHT, isCompactHeight } from '@/lib/home-layout';

describe('isCompactHeight', () => {
  it('treats the short reference screens as compact', () => {
    expect(isCompactHeight(640)).toBe(true);
    expect(isCompactHeight(667)).toBe(true);
  });

  it('keeps the full layout on regular and large phones', () => {
    expect(isCompactHeight(COMPACT_MAX_HEIGHT)).toBe(false);
    expect(isCompactHeight(812)).toBe(false);
    expect(isCompactHeight(932)).toBe(false);
  });

  it('ignores an unmeasured window', () => {
    expect(isCompactHeight(0)).toBe(false);
  });
});
