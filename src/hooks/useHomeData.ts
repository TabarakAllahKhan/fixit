import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { deleteAppliance as deleteApplianceRequest } from '@/lib/appliance-api';
import {
  removeAppliance,
  removeApplianceDiagnoses,
  runApplianceDeletion,
  type DeletionOutcome,
} from '@/lib/appliance-deletion';
import { attachApplianceNames, listAppliances, listDiagnosisSessions } from '@/lib/home-api';
import { getErrorMessage } from '@/lib/home-presentation';
import type { Appliance, DiagnosisSummary } from '@/types/home';

export interface HomeSection<T> {
  items: T[];
  loading: boolean;
  error: string | null;
}

/** The backend page cap; enough newest sessions to find the active one and fill the stats row. */
const HOME_SESSION_LIMIT = 100;

const INITIAL_APPLIANCES: HomeSection<Appliance> = { items: [], loading: true, error: null };
const INITIAL_DIAGNOSES: HomeSection<DiagnosisSummary> = { items: [], loading: true, error: null };

/** Loads only the authenticated user's own appliances and diagnosis sessions. */
export function useHomeData() {
  const { accessToken } = useAuth();
  const [appliances, setAppliances] = useState<HomeSection<Appliance>>(INITIAL_APPLIANCES);
  const [diagnoses, setDiagnoses] = useState<HomeSection<DiagnosisSummary>>(INITIAL_DIAGNOSES);
  /** Server total of the user's diagnoses; null until known (never shown as 0). */
  const [diagnosisTotal, setDiagnosisTotal] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [deletingIds, setDeletingIds] = useState<ReadonlySet<string>>(() => new Set());
  // Synchronous guard against double taps; state alone updates too late.
  const pendingDeletesRef = useRef(new Set<string>());
  // A list request started before a delete finished must not bring it back.
  const deletedIdsRef = useRef(new Set<string>());

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const token = accessToken;
      // Retry increments `attempt`; referencing it here keeps the effect in
      // sync with the explicit refresh trigger.
      void attempt;

      setAppliances({ items: [], loading: true, error: null });
      setDiagnoses({ items: [], loading: true, error: null });

      void (async () => {
        const [applianceResult, sessionResult] = await Promise.allSettled([
          listAppliances(token),
          listDiagnosisSessions(token, HOME_SESSION_LIMIT),
        ]);
        if (!active) return;

        const deleted = deletedIdsRef.current;
        const applianceItems =
          applianceResult.status === 'fulfilled'
            ? applianceResult.value.items.filter((appliance) => !deleted.has(appliance.id))
            : [];

        if (applianceResult.status === 'fulfilled') {
          setAppliances({ items: applianceItems, loading: false, error: null });
        } else {
          setAppliances({ items: [], loading: false, error: getErrorMessage(applianceResult.reason) });
        }

        if (sessionResult.status !== 'fulfilled') {
          setDiagnosisTotal(null);
          setDiagnoses({ items: [], loading: false, error: getErrorMessage(sessionResult.reason) });
          return;
        }

        // Each session already carries its persisted, user-entered errorCode.
        const summaries: DiagnosisSummary[] = attachApplianceNames(sessionResult.value.items, applianceItems);
        setDiagnosisTotal(sessionResult.value.total);
        setDiagnoses({ items: summaries, loading: false, error: null });
      })();

      return () => {
        active = false;
      };
    }, [accessToken, attempt]),
  );

  const refresh = useCallback(() => setAttempt((value) => value + 1), []);

  /** Deletes one owned appliance; Home state changes only after the backend confirms. */
  const deleteAppliance = useCallback(
    async (id: string): Promise<DeletionOutcome> => {
      // Checked before touching deletingIds so a duplicate tap cannot clear the
      // in-flight request's spinner when it returns early.
      if (pendingDeletesRef.current.has(id)) return { status: 'duplicate' };
      setDeletingIds((previous) => new Set(previous).add(id));

      const outcome = await runApplianceDeletion(id, pendingDeletesRef.current, (target) =>
        deleteApplianceRequest(accessToken, target),
      );

      setDeletingIds((previous) => {
        const next = new Set(previous);
        next.delete(id);
        return next;
      });

      if (outcome.status === 'deleted') {
        deletedIdsRef.current.add(id);
        setAppliances((previous) => ({ ...previous, items: removeAppliance(previous.items, id) }));
        setDiagnoses((previous) => ({ ...previous, items: removeApplianceDiagnoses(previous.items, id) }));
      }
      return outcome;
    },
    [accessToken],
  );

  return { appliances, diagnoses, diagnosisTotal, refresh, deleteAppliance, deletingIds };
}
