import { Easing, interpolate } from 'remotion';

const OPTIONS = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) };

// 0 → 1 (or `from` → `to`) between two frames, eased out and clamped.
export const tween = (frame, start, end, from = 0, to = 1) => interpolate(frame, [start, end], [from, to], OPTIONS);
