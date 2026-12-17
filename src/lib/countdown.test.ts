import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCountdown } from '@/lib/countdown';

describe('createCountdown', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('ticks each second, then finishes exactly once', () => {
    const countdown = createCountdown();
    const onTick = vi.fn();
    const onDone = vi.fn();

    expect(countdown.start(2, onTick, onDone)).toBe(true);
    expect(onTick.mock.calls).toEqual([[2]]);

    vi.advanceTimersByTime(1000);
    expect(onTick.mock.calls).toEqual([[2], [1]]);
    expect(onDone).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(countdown.isRunning()).toBe(false);

    vi.advanceTimersByTime(10_000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('ignores a second start while running', () => {
    const countdown = createCountdown();
    const first = vi.fn();
    const second = vi.fn();

    countdown.start(2, vi.fn(), first);
    vi.advanceTimersByTime(500);
    expect(countdown.start(2, vi.fn(), second)).toBe(false);
    vi.advanceTimersByTime(5000);

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('never finishes once cancelled, and can be started again', () => {
    const countdown = createCountdown();
    const cancelled = vi.fn();
    const restarted = vi.fn();

    countdown.start(2, vi.fn(), cancelled);
    vi.advanceTimersByTime(1999);
    countdown.cancel();
    vi.advanceTimersByTime(5000);
    expect(cancelled).not.toHaveBeenCalled();

    expect(countdown.start(2, vi.fn(), restarted)).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(restarted).toHaveBeenCalledTimes(1);
  });
});
