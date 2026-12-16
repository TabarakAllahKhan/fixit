import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { listAllDiagnoses } from '@/lib/diagnosis-api';
import { attachApplianceNames, listAppliances } from '@/lib/home-api';
import { getErrorMessage } from '@/lib/home-presentation';
import type { Appliance, DiagnosisSummary } from '@/types/home';

export interface DiagnosisHistory {
  items: DiagnosisSummary[];
  /** The owner's saved appliances; empty when that lookup failed. */
  appliances: Appliance[];
  loading: boolean;
  error: string | null;
}

/**
 * The signed-in user's diagnosis sessions, most recently active first, with appliance names
 * resolved from their saved appliances. Reloads whenever the screen gains focus.
 */
export function useDiagnosisHistory() {
  const { accessToken } = useAuth();
  const [history, setHistory] = useState<DiagnosisHistory>({ items: [], appliances: [], loading: true, error: null });
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void attempt;
      setHistory((previous) => ({ ...previous, loading: true, error: null }));

      void (async () => {
        const [sessions, appliances] = await Promise.allSettled([
          listAllDiagnoses(accessToken),
          listAppliances(accessToken),
        ]);
        if (!active) return;

        if (sessions.status !== 'fulfilled') {
          setHistory({ items: [], appliances: [], loading: false, error: getErrorMessage(sessions.reason) });
          return;
        }
        // A failed appliance lookup only costs the names; the sessions still show.
        const applianceItems = appliances.status === 'fulfilled' ? appliances.value.items : [];
        const items = attachApplianceNames(sessions.value, applianceItems);
        setHistory({ items, appliances: applianceItems, loading: false, error: null });
      })();

      return () => {
        active = false;
      };
    }, [accessToken, attempt]),
  );

  const refresh = useCallback(() => setAttempt((value) => value + 1), []);

  return { history, refresh };
}
