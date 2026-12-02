import { formatSessionDate } from '@/lib/home-presentation';
import type { DiagnosisSession, Paginated } from '@/types/home';

/**
 * Display state of a session. Status and verdict stay separate on the data; this
 * only combines them for the label, in the approved priority order:
 * COMPLETED, then OPEN + verdict, then OPEN with no verdict.
 */
export type SessionStateKey = 'completed' | 'technician' | 'part' | 'fixed' | 'unresolved' | 'progress' | 'abandoned';

export const SESSION_STATE_LABEL: Record<SessionStateKey, string> = {
  completed: 'Completed',
  technician: 'Technician Required',
  part: 'Part Needed',
  fixed: 'Fixed',
  unresolved: 'Unresolved',
  progress: 'In Progress',
  abandoned: 'Abandoned',
};

export function getSessionState(session: Pick<DiagnosisSession, 'status' | 'verdict'>): SessionStateKey {
  if (session.status === 'COMPLETED') return 'completed';
  // Not in the approved list and not produced by any endpoint today; kept
  // distinct so an abandoned session is never shown as live work.
  if (session.status === 'ABANDONED') return 'abandoned';
  switch (session.verdict) {
    case 'TECHNICIAN_REQUIRED':
      return 'technician';
    case 'NEEDS_PART':
      return 'part';
    case 'FIXED':
      return 'fixed';
    case 'UNRESOLVED':
      return 'unresolved';
    default:
      return 'progress';
  }
}

export interface ApplianceSessionCardText {
  title: string;
  /** "Error E4" when there is both a symptom and an error code; otherwise empty. */
  meta: string;
  state: SessionStateKey;
  label: string;
  /** Last activity (updatedAt), the order the list is sorted by. */
  date: string;
}

/** Card copy for one session; never invents missing details. */
export function getApplianceSessionCardText(session: DiagnosisSession): ApplianceSessionCardText {
  const symptom = session.symptom?.replace(/\s+/g, ' ').trim();
  const code = session.errorCode?.trim();
  const state = getSessionState(session);
  return {
    title: symptom || (code ? `Error ${code}` : 'Diagnosis'),
    meta: symptom && code ? `Error ${code}` : '',
    state,
    label: SESSION_STATE_LABEL[state],
    date: formatSessionDate(session.updatedAt),
  };
}

/** Only an OPEN session can take more messages (the backend decides; TECHNICIAN_REQUIRED stays OPEN). */
export function isTechnicianRequired(session: Pick<DiagnosisSession, 'status' | 'verdict'> | null): boolean {
  return session?.verdict === 'TECHNICIAN_REQUIRED' && session.status === 'OPEN';
}

/**
 * Carries a turn's backend-decided progress (status and verdict) onto the loaded
 * session so the safety banner appears the moment the backend sets the verdict.
 * The client only mirrors what the backend returned; it never decides a verdict.
 * A null verdict never clears one already set (hazards are sticky server-side).
 */
export function applyTurnProgress(
  session: DiagnosisSession,
  progress: { status: 'OPEN' | 'COMPLETED'; verdict: DiagnosisSession['verdict'] },
): DiagnosisSession {
  return { ...session, status: progress.status, verdict: progress.verdict ?? session.verdict };
}

/**
 * Appends a freshly loaded page. Offset paging over `updatedAt` can shift while
 * the user scrolls (a session updated elsewhere jumps to the top), so a session
 * that was already loaded is kept once, in its first position.
 */
export function appendSessionPage(
  current: readonly DiagnosisSession[],
  page: readonly DiagnosisSession[],
): DiagnosisSession[] {
  const seen = new Set(current.map((session) => session.id));
  return [...current, ...page.filter((session) => !seen.has(session.id))];
}

export function hasMoreSessions(result: Pick<Paginated<unknown>, 'page' | 'totalPages'>): boolean {
  return result.page < result.totalPages;
}

/** "View all" is useful only when the first page did not already show everything. */
export function shouldShowViewAll(total: number, shown: number): boolean {
  return total > shown;
}

export function formatDiagnosisCount(total: number): string {
  return total === 1 ? '1 diagnosis' : `${total} diagnoses`;
}

/** Caption under Delete appliance; the count is always singular-aware. */
export function formatDeleteWarning(total: number): string {
  if (total <= 0) return 'Deletes this appliance.';
  return total === 1
    ? 'Deletes this appliance and its 1 diagnosis.'
    : `Deletes this appliance and all ${total} of its diagnoses.`;
}
