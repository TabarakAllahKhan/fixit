import { useSyncExternalStore } from 'react';
import { getDeletedDiagnosisIds, subscribeDeletedDiagnoses } from '@/lib/diagnosis-deletion';

/** Ids deleted in this app run; lists filter these out. */
export function useDeletedDiagnosisIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribeDeletedDiagnoses, getDeletedDiagnosisIds, getDeletedDiagnosisIds);
}
