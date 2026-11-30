/** Below this window width a two-column card would truncate brand/model text too hard. */
export const SINGLE_COLUMN_MAX_WIDTH = 320;

/** Two columns on normal phone widths; one column only on very narrow screens. */
export function getGridColumnCount(windowWidth: number): 1 | 2 {
  return windowWidth > 0 && windowWidth < SINGLE_COLUMN_MAX_WIDTH ? 1 : 2;
}

/**
 * Splits items into fixed-width rows. The last row is padded with `null` so
 * every card in the grid keeps the same width (an odd card does not stretch).
 */
export function chunkIntoRows<T>(items: readonly T[], columns: number): (T | null)[][] {
  const size = Math.max(1, Math.floor(columns));
  const rows: (T | null)[][] = [];
  for (let index = 0; index < items.length; index += size) {
    const row: (T | null)[] = items.slice(index, index + size);
    while (row.length < size) row.push(null);
    rows.push(row);
  }
  return rows;
}
