import { ApiError } from '@/lib/api';
import type { DiagnosisProgress } from '@/types/diagnosis';
import type { DiagnosisMessage, DiagnosisSession } from '@/types/home';

// Completing a diagnosis after the user confirms the fix. The backend alone
// decides: this only submits the challenge it issued, and the session changes
// only to what the server returns.

export type CompletionAction = 'AUTO_CONFIRM' | 'OFFER_CONFIRM';

type ConfirmableSession = Pick<DiagnosisSession, 'status' | 'verdict'>;

/** What a turn's challenge allows, or null when there is nothing usable. */
export function completionAction(
  progress: DiagnosisProgress,
  session: ConfirmableSession,
  now: number,
): CompletionAction | null {
  if (session.status !== 'OPEN' || session.verdict === 'TECHNICIAN_REQUIRED' || !progress.fixChallenge) return null;
  const expiresAt = Date.parse(progress.fixChallengeExpiresAt ?? '');
  if (!(expiresAt > now)) return null;
  return progress.resolution === 'USER_CONFIRMED' ? 'AUTO_CONFIRM' : 'OFFER_CONFIRM';
}

/**
 * The progress stored with the last assistant message: the only challenge the
 * server may still accept. A reopened chat offers it and never auto-confirms.
 */
export function latestChallenge(messages: DiagnosisMessage[]): DiagnosisProgress | null {
  const last = [...messages].reverse().find((message) => message.role === 'ASSISTANT');
  const progress = (last?.metadata as { progress?: Partial<DiagnosisProgress> } | null | undefined)?.progress;
  if (typeof progress?.fixChallenge !== 'string') return null;
  return { ...(progress as DiagnosisProgress), resolution: undefined };
}

export type FixConfirmationState =
  | { status: 'idle' }
  | { status: 'offered'; challengeId: string }
  /** `auto`: submitted without a tap. */
  | { status: 'confirming'; challengeId: string; auto: boolean }
  /** The request did not get an answer; the same challenge can be retried. */
  | { status: 'failed'; challengeId: string }
  /** The challenge was refused; the user has to say it is fixed again. */
  | { status: 'invalid' };

export interface FixConfirmationDeps {
  confirm: (challengeId: string) => Promise<DiagnosisSession>;
  refetch: () => Promise<DiagnosisSession>;
  /** Receives server session snapshots only. */
  onSession: (session: DiagnosisSession) => void;
  onState: (state: FixConfirmationState) => void;
}

export function createFixConfirmation(deps: FixConfirmationDeps) {
  let state: FixConfirmationState = { status: 'idle' };
  let inFlight = false;
  // Bumped by every new turn, so a late failure never revives an old challenge.
  let generation = 0;
  const autoSubmitted = new Set<string>();

  function set(next: FixConfirmationState): void {
    state = next;
    deps.onState(next);
  }

  async function submit(challengeId: string, auto: boolean): Promise<void> {
    if (inFlight) return;
    inFlight = true;
    const started = generation;
    set({ status: 'confirming', challengeId, auto });
    try {
      deps.onSession(await deps.confirm(challengeId));
      set({ status: 'idle' });
    } catch (error) {
      const code = error instanceof ApiError ? error.code : null;
      let next: FixConfirmationState = { status: 'failed', challengeId };
      if (code === 'INVALID_FIX_CONFIRMATION') next = { status: 'invalid' };
      if (code === 'SESSION_CLOSED') {
        // Already closed, for example when an earlier response was lost.
        try {
          deps.onSession(await deps.refetch());
          next = { status: 'idle' };
        } catch {
          // Retrying reaches this branch again and refetches.
        }
      }
      if (started === generation) set(next);
    } finally {
      inFlight = false;
    }
  }

  return {
    /** Call for each new turn, and with `latestChallenge` after loading. */
    async handle(progress: DiagnosisProgress | null, session: ConfirmableSession): Promise<void> {
      generation += 1;
      const action = progress ? completionAction(progress, session, Date.now()) : null;
      const challengeId = progress?.fixChallenge;
      if (!action || !challengeId) return set({ status: 'idle' });
      if (action === 'AUTO_CONFIRM' && !inFlight && !autoSubmitted.has(challengeId)) {
        autoSubmitted.add(challengeId);
        return submit(challengeId, true);
      }
      set({ status: 'offered', challengeId });
    },
    /** "Yes, it's fixed" and "Try again". */
    async confirm(): Promise<void> {
      if (state.status === 'offered' || state.status === 'failed') await submit(state.challengeId, false);
    },
    /** "Not yet": only hides the card. */
    dismiss(): void {
      if (!inFlight) set({ status: 'idle' });
    },
  };
}

export type ConfirmationCard = 'offer' | 'auto' | 'busy' | 'failed' | 'refused';

/**
 * What the chat shows (Penpot "Diagnosis Chat" 06–06h): the card under the last
 * reply, and whether the composer is locked while a confirmation is in flight.
 */
export function confirmationView(
  state: FixConfirmationState,
  session: ConfirmableSession,
): { card: ConfirmationCard | null; composerLocked: boolean } {
  if (session.status !== 'OPEN' || session.verdict === 'TECHNICIAN_REQUIRED' || state.status === 'idle') {
    return { card: null, composerLocked: false };
  }
  if (state.status === 'confirming') return { card: state.auto ? 'auto' : 'busy', composerLocked: true };
  const card = state.status === 'offered' ? 'offer' : state.status === 'failed' ? 'failed' : 'refused';
  return { card, composerLocked: false };
}
