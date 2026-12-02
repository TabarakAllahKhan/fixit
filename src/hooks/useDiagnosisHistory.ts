import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { attachApplianceNames, listAppliances, listDiagnosisSessions } from '@/lib/home-api';
import { getErrorMessage } from '@/lib/home-presentation';
import type { DiagnosisSummary } from '@/types/home';

/** Backend page size cap is 100; one page of the newest sessions covers the history for now. */
const HISTORY_LIMIT = 50;

export interface DiagnosisHistory {
  items: DiagnosisSummary[];
  loading: boolean;
  error: string | null;
}

/**
 * The signed-in user's diagnosis sessions, newest first, with appliance names
 * resolved from their saved appliances. Reloads whenever the screen gains focus.
 */
export function useDiagnosisHistory() {
  const { accessToken } = useAuth();
  const [history, setHistory] = useState<DiagnosisHistory>({ items: [], loading: true, error: null });
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void attempt;
      setHistory((previous) => ({ ...previous, loading: true, error: null }));

      void (async () => {
        const [sessions, appliances] = await Promise.allSettled([
          listDiagnosisSessions(accessToken, HISTORY_LIMIT),
          listAppliances(accessToken),
        ]);
        if (!active) return;

        if (sessions.status !== 'fulfilled') {
          setHistory({ items: [], loading: false, error: getErrorMessage(sessions.reason) });
          return;
        }
        // A failed appliance lookup only costs the names; the sessions still show.
        const applianceItems = appliances.status === 'fulfilled' ? appliances.value.items : [];
        const items = attachApplianceNames(sessions.value.items, applianceItems).sort(
          (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
        );
        setHistory({ items, loading: false, error: null });
      })();

      return () => {
        active = false;
      };
    }, [accessToken, attempt]),
  );

  const refresh = useCallback(() => setAttempt((value) => value + 1), []);

  return { history, refresh };
}
