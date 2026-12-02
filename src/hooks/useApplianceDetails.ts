import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import { deleteAppliance, getAppliance } from '@/lib/appliance-api';
import { runApplianceDeletion, type DeletionOutcome } from '@/lib/appliance-deletion';
import { APPLIANCE_RECENT_LIMIT, listApplianceDiagnoses } from '@/lib/diagnosis-api';
import { getErrorMessage } from '@/lib/home-presentation';
import type { Appliance, DiagnosisSession } from '@/types/home';

export type ApplianceDetailsState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      appliance: Appliance;
      /** The five most recent sessions, newest activity first. */
      sessions: DiagnosisSession[];
      /** Total sessions for this appliance (for "View all history (N)"). */
      total: number;
      /** The list failed while the appliance itself loaded: show an inline retry. */
      sessionsError: string | null;
    };

/** A missing and a foreign appliance are the same 404 for the caller. */
export function isApplianceGone(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'APPLIANCE_NOT_FOUND' || error.status === 404);
}

/**
 * Appliance Details data: the appliance and its five most recent sessions load
 * in parallel and reload whenever the screen regains focus, so a chat you just
 * left moves to the top. Only summaries are loaded, never messages.
 */
export function useApplianceDetails(applianceId: string | undefined) {
  const { accessToken } = useAuth();
  const [state, setState] = useState<ApplianceDetailsState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const pendingDeletes = useRef(new Set<string>());
  const [deleting, setDeleting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void attempt;
      if (!applianceId) {
        setState({ status: 'unavailable' });
        return undefined;
      }
      // Keep what is on screen while refocusing; only a first load shows the skeleton.
      setState((previous) => (previous.status === 'ready' ? previous : { status: 'loading' }));

      void (async () => {
        const [appliance, sessions] = await Promise.allSettled([
          getAppliance(accessToken, applianceId),
          listApplianceDiagnoses(accessToken, applianceId, { page: 1, limit: APPLIANCE_RECENT_LIMIT }),
        ]);
        if (!active) return;

        if (appliance.status !== 'fulfilled') {
          setState(
            isApplianceGone(appliance.reason)
              ? { status: 'unavailable' }
              : { status: 'error', message: getErrorMessage(appliance.reason) },
          );
          return;
        }
        if (sessions.status !== 'fulfilled' && isApplianceGone(sessions.reason)) {
          setState({ status: 'unavailable' });
          return;
        }
        setState({
          status: 'ready',
          appliance: appliance.value,
          sessions: sessions.status === 'fulfilled' ? sessions.value.items : [],
          total: sessions.status === 'fulfilled' ? sessions.value.total : 0,
          sessionsError: sessions.status === 'fulfilled' ? null : getErrorMessage(sessions.reason),
        });
      })();

      return () => {
        active = false;
      };
    }, [accessToken, applianceId, attempt]),
  );

  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  /** One DELETE at a time; the caller navigates away on `deleted`. */
  const remove = useCallback(async (): Promise<DeletionOutcome> => {
    if (!applianceId) return { status: 'failed', message: 'This appliance could not be found.' };
    setDeleting(true);
    try {
      return await runApplianceDeletion(applianceId, pendingDeletes.current, (id) => deleteAppliance(accessToken, id));
    } finally {
      setDeleting(false);
    }
  }, [accessToken, applianceId]);

  return { state, reload, remove, deleting };
}
