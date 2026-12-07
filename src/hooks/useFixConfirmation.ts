import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { createFixConfirmation, type FixConfirmationState } from '@/lib/diagnosis-completion';
import { confirmDiagnosisFix, getDiagnosisSession } from '@/lib/diagnosis-api';
import type { DiagnosisProgress } from '@/types/diagnosis';
import type { DiagnosisSession } from '@/types/home';

/** React binding for `createFixConfirmation`; all rules live there. */
export function useFixConfirmation(
  sessionId: string,
  onSession: (session: DiagnosisSession) => void,
  /** Observes a failed `/confirm` (the chat checks for a deleted session). */
  onConfirmError?: (error: unknown) => void,
) {
  const { accessToken } = useAuth();
  const [state, setState] = useState<FixConfirmationState>({ status: 'idle' });

  // A token refresh must not recreate the controller and lose its guards.
  const latest = useRef({ accessToken, onSession, onConfirmError });
  useEffect(() => {
    latest.current = { accessToken, onSession, onConfirmError };
  }, [accessToken, onSession, onConfirmError]);

  const held = useRef<{ sessionId: string; controller: ReturnType<typeof createFixConfirmation> } | null>(null);
  const controller = useCallback(() => {
    if (held.current?.sessionId !== sessionId) {
      held.current = {
        sessionId,
        controller: createFixConfirmation({
          confirm: (challengeId) =>
            confirmDiagnosisFix(latest.current.accessToken, sessionId, challengeId).catch((error: unknown) => {
              latest.current.onConfirmError?.(error);
              throw error;
            }),
          refetch: () => getDiagnosisSession(latest.current.accessToken, sessionId),
          onSession: (session) => latest.current.onSession(session),
          onState: setState,
        }),
      };
    }
    return held.current.controller;
  }, [sessionId]);

  const handle = useCallback(
    (progress: DiagnosisProgress | null, session: Pick<DiagnosisSession, 'status' | 'verdict'>) =>
      controller().handle(progress, session),
    [controller],
  );
  const confirm = useCallback(() => controller().confirm(), [controller]);
  const dismiss = useCallback(() => controller().dismiss(), [controller]);

  return { state, handle, confirm, dismiss };
}
