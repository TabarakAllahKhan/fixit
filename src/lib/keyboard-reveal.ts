/** Room kept under a field that is not the last one, so the next one shows. */
export const REVEAL_BELOW = 96;
/** Gap kept between the submit button and the keyboard. */
export const BUTTON_GAP = 12;
/** Gap kept above a focused field that had scrolled out of the top. */
const REVEAL_ABOVE = 40;
/** Smallest gap above the field when making room for the button. */
const MIN_ABOVE = 8;

interface Frame {
  /** Current scroll offset. */
  scrollY: number;
  /** Focused field, in window coordinates. */
  fieldTop: number;
  fieldHeight: number;
  /** Top of the scroll area and of the keyboard, in window coordinates. */
  areaTop: number;
  keyboardTop: number;
  /** Bottom of the submit button; pass it only while the last field is focused. */
  buttonBottom?: number;
}

/**
 * The smallest scroll that shows the focused field above the keyboard. Returns
 * the current offset when the field is already visible, so nothing moves.
 */
export function revealOffset({ scrollY, fieldTop, fieldHeight, areaTop, keyboardTop, buttonBottom }: Frame): number {
  const above = areaTop + REVEAL_ABOVE - fieldTop;
  if (above > 0) return Math.max(0, scrollY - above);
  const bottom = buttonBottom === undefined ? fieldTop + fieldHeight + REVEAL_BELOW : buttonBottom + BUTTON_GAP;
  const below = bottom - keyboardTop;
  if (below <= 0) return scrollY;
  // Never push the field itself above the top of the scroll area.
  const room = fieldTop - areaTop - (buttonBottom === undefined ? REVEAL_ABOVE : MIN_ABOVE);
  return scrollY + Math.max(0, Math.min(below, room));
}
