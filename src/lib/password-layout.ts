// How much of the Change password screen fits without scrolling. Pure: no
// react-native imports.

/** `full` and `medium` show the lock ring; `compact` and `tight` only the top bar. */
export type PasswordDensity = 'full' | 'medium' | 'compact' | 'tight';

/** Content height of each density in dp, without safe-area insets or errors. */
const HEIGHTS = { full: 727, medium: 665, compact: 499 } as const;

interface Space {
  /** Height the screen has, keyboard already subtracted. 0 until measured. */
  height: number;
  insetTop: number;
  insetBottom: number;
  currentError: boolean;
  nextError: boolean;
  formError: boolean;
}

export function passwordDensity(space: Space): PasswordDensity {
  if (space.height === 0) return 'full';
  let extra = 0;
  if (space.currentError) extra += 30;
  // The error takes the meter's place, so the field gets shorter.
  if (space.nextError) extra -= 70;
  if (space.formError) extra += 76;

  const room = space.height - space.insetTop - space.insetBottom - extra;
  if (room >= HEIGHTS.full) return 'full';
  if (room >= HEIGHTS.medium) return 'medium';
  if (room >= HEIGHTS.compact) return 'compact';
  return 'tight';
}
