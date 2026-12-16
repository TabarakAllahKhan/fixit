import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_FRAMES,
  countStart,
  shimmerX,
  spinnerDegrees,
  springAt,
  tileAt,
} from '@/lib/profile-activity-motion';

describe('springAt', () => {
  it('rests at 0 before the start and settles at 1', () => {
    expect(springAt(-5, 16, 140)).toBe(0);
    expect(springAt(0, 16, 140)).toBe(0);
    expect(springAt(60, 16, 140)).toBeCloseTo(1, 3);
  });

  it('overshoots a little when under-damped', () => {
    const peak = Math.max(...Array.from({ length: 40 }, (_, frame) => springAt(frame, 9, 180)));
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThan(1.4);
  });

  it('stays continuous when damping is critical or higher', () => {
    expect(springAt(10, 40, 100)).toBeGreaterThan(0);
    expect(springAt(120, 40, 100)).toBeCloseTo(1, 3);
  });
});

describe('tileAt', () => {
  it('shows loading until the count starts', () => {
    expect(tileAt(0, 12, 0).loading).toBe(true);
    expect(tileAt(19, 12, 0).loading).toBe(true);
    expect(tileAt(20, 12, 0).loading).toBe(false);
    expect(countStart(6)).toBe(26);
    expect(tileAt(25, 12, 6).loading).toBe(true);
  });

  it('counts from 0 to the real value and never beyond it', () => {
    expect(tileAt(20, 12, 0).value).toBe(0);
    let last = 0;
    for (let frame = 20; frame <= ACTIVITY_FRAMES; frame += 1) {
      const { value } = tileAt(frame, 12, 0);
      expect(value).toBeGreaterThanOrEqual(last);
      expect(value).toBeLessThanOrEqual(12);
      last = value;
    }
    expect(last).toBe(12);
  });

  it('ends with a full ring, a settled entrance and no leftover pop', () => {
    const end = tileAt(ACTIVITY_FRAMES + 60, 4, 6);
    expect(end.progress).toBe(1);
    expect(end.value).toBe(4);
    expect(end.enter).toBeCloseTo(1, 3);
    expect(end.scale).toBeCloseTo(1, 2);
  });

  it('keeps zero as zero', () => {
    expect(tileAt(ACTIVITY_FRAMES, 0, 0).value).toBe(0);
  });
});

describe('loading cycle', () => {
  it('sweeps the shimmer across the placeholder', () => {
    expect(shimmerX(0)).toBe(-40);
    expect(shimmerX(24)).toBe(80);
  });

  it('turns the spinner once per cycle', () => {
    expect(spinnerDegrees(0)).toBe(0);
    expect(spinnerDegrees(24)).toBe(360);
  });
});
