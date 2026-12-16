import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { listAllDiagnoses } from '@/lib/diagnosis-api';
import type { DiagnosisSession } from '@/types/home';

export interface ApplianceActivity {
  /** Null until the first load succeeds; a later failure keeps the loaded list. */
  sessions: DiagnosisSession[] | null;
  failed: boolean;
}

/**
 * The diagnoses behind the Appliances tab's statuses and counts (the appliance
 * list carries neither). Reloads whenever the tab gains focus, and on `reload`.
 */
export function useApplianceActivity() {
  const { accessToken } = useAuth();
  const [activity, setActivity] = useState<ApplianceActivity>({ sessions: null, failed: false });
  // Only the latest request may write; leaving the tab cancels it.
  const requestIdRef = useRef(0);

  const reload = useCallback(() => {
    const requestId = ++requestIdRef.current;
    setActivity((previous) => ({ ...previous, failed: false }));

    listAllDiagnoses(accessToken).then(
      (sessions) => {
        if (requestId === requestIdRef.current) setActivity({ sessions, failed: false });
      },
      () => {
        if (requestId === requestIdRef.current) setActivity((previous) => ({ ...previous, failed: true }));
      },
    );
  }, [accessToken]);

  useFocusEffect(
    useCallback(() => {
      reload();
      return () => {
        requestIdRef.current += 1;
      };
    }, [reload]),
  );

  return { ...activity, reload };
}
