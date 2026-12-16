import { profileBlueMotion } from '@/constants/theme';

/*
 * Frame maths of the Profile activity card. It is the mockup's Remotion
 * composition (`mockups/home-blue/remotion-activity.js`, 30 fps) written as
 * plain functions of the frame number, so the app can run it on the UI thread
 * with one Reanimated shared value as the clock. Remotion itself does not run
 * in React Native.
 */

const M = profileBlueMotion.activity;

/** Frames of the whole card: loading, both counts, and the last pop. */
export const ACTIVITY_FRAMES = M.loadEnd + M.stagger + M.countFrames + M.tail;

/**
 * Remotion's `spring()` from 0 to 1 (mass 1, no clamping), as the closed-form
 * damped oscillator. `frame` below zero is the start position.
 */
export function springAt(frame: number, damping: number, stiffness: number): number {
  'worklet';
  if (frame <= 0) return 0;
  const t = frame / M.fps;
  const w0 = Math.sqrt(stiffness);
  const zeta = damping / (2 * w0);
  if (zeta >= 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  const wd = w0 * Math.sqrt(1 - zeta * zeta);
  return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
}

/** Frame at which a tile with this delay stops loading and starts counting. */
export function countStart(delay: number): number {
  'worklet';
  return M.loadEnd + delay;
}

export interface TileFrame {
  /** 0 to 1 entrance spring (may overshoot slightly). */
  enter: number;
  /** True until the count starts. */
  loading: boolean;
  /** 0 to 1 eased progress of the count and the ring. */
  progress: number;
  /** Whole number shown while counting. */
  value: number;
  /** Pop at the end of the count. */
  scale: number;
}

/** One stat tile at `frame`. `delay` is the tile's start offset in frames. */
export function tileAt(frame: number, count: number, delay: number): TileFrame {
  'worklet';
  const start = M.loadEnd + delay;
  const enter = springAt(frame - delay, M.enterSpring.damping, M.enterSpring.stiffness);
  const raw = Math.min(1, Math.max(0, (frame - start) / M.countFrames));
  const progress = 1 - Math.pow(1 - raw, 3);
  const pop = springAt(frame - start - M.countFrames + 4, M.popSpring.damping, M.popSpring.stiffness);
  return {
    enter,
    loading: frame < start,
    progress,
    value: Math.round(progress * count),
    scale: 1 + M.popAmount * Math.sin(Math.PI * Math.min(pop, 1)),
  };
}

/** Horizontal position (dp) of the shimmer bar for a loading cycle frame. */
export function shimmerX(cycleFrame: number): number {
  'worklet';
  return -40 + (cycleFrame / M.shimmerFrames) * 120;
}

/** Spinner angle (degrees): one turn per loading cycle. */
export function spinnerDegrees(cycleFrame: number): number {
  'worklet';
  return (cycleFrame / M.shimmerFrames) * 360;
}
