/**
 * Window heights below this use the approved compact Home layout (Penpot
 * "Home — 03 Compact Screen & States": 375×667, and 360×640 Android phones).
 * Taller phones keep the full layout.
 */
export const COMPACT_MAX_HEIGHT = 700;

export function isCompactHeight(windowHeight: number): boolean {
  return windowHeight > 0 && windowHeight < COMPACT_MAX_HEIGHT;
}
