import type { DiagnosisSummary } from '@/types/home';

/** Home shows only the most recent few previous diagnoses; the Diagnoses tab lists the rest. */
export const PAST_DIAGNOSES_LIMIT = 2;

/**
 * The previous diagnoses for Home: everything except the active session (which
 * already has its own card, so it never appears twice), newest first, capped.
 */
export function selectPastDiagnoses(
  items: readonly DiagnosisSummary[],
  activeId: string | null,
  limit: number = PAST_DIAGNOSES_LIMIT,
): DiagnosisSummary[] {
  return items
    .filter((item) => item.id !== activeId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, limit);
}
