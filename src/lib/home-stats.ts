import type { DiagnosisSummary } from '@/types/home';

/** "Good evening, Sara"; without a username it is just "Good evening". */
export function getGreetingLine(now: Date, username: string | null | undefined): string {
  const hour = now.getHours();
  const word = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const name = username?.trim();
  return name ? `${word}, ${name.charAt(0).toUpperCase()}${name.slice(1)}` : word;
}

export interface HomeStats {
  /** Server total of the user's diagnoses (not only the loaded page). */
  total: number;
  /** Sessions whose backend verdict is FIXED, among the loaded sessions. */
  fixed: number;
  /** Sessions whose backend verdict is TECHNICIAN_REQUIRED, among the loaded sessions. */
  technician: number;
  /** Fixed share of the loaded sessions, 0 to 1 (the ring). */
  fixedShare: number;
}

/**
 * Home stats row. The backend has no counts endpoint, so Fixed and technician
 * come from the sessions Home loaded; `total` is the server's own count. The
 * verdicts are the backend's: the app never infers them.
 */
export function getHomeStats(sessions: readonly DiagnosisSummary[], total: number): HomeStats {
  const fixed = sessions.filter((session) => session.verdict === 'FIXED').length;
  const technician = sessions.filter((session) => session.verdict === 'TECHNICIAN_REQUIRED').length;
  return {
    total,
    fixed,
    technician,
    fixedShare: sessions.length === 0 ? 0 : Math.min(1, fixed / sessions.length),
  };
}

export type TimelineState = 'done' | 'now' | 'todo';

export interface TimelineStep {
  label: string;
  state: TimelineState;
  /** Small second line under the current step. */
  note?: string;
}

/**
 * The four steps of the in-progress card. Only what the app really knows is
 * shown as done: the intake always opens the chat, and the safety check counts
 * as passed unless the backend asked for a technician.
 */
export function getTimelineSteps(session: Pick<DiagnosisSummary, 'verdict'>): TimelineStep[] {
  const safe = session.verdict !== 'TECHNICIAN_REQUIRED';
  return [
    { label: 'Intake sent: brand, model, symptoms', state: 'done' },
    safe
      ? { label: 'Safety check passed', state: 'done' }
      : { label: 'Safety check: a technician is advised', state: 'now' },
    safe
      ? { label: 'Troubleshooting with Fixit AI', state: 'now', note: 'Pick up where you left off' }
      : { label: 'Troubleshooting with Fixit AI', state: 'todo' },
    { label: 'Confirm the fix', state: 'todo' },
  ];
}
