import { useCallback, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { deleteDiagnosisSession } from '@/lib/diagnosis-api';
import {
  ALREADY_DELETED_MESSAGE,
  DELETED_MESSAGE,
  runDiagnosisDeletion,
  type Rect,
} from '@/lib/diagnosis-deletion';

export type DeleteDiagnosisStage =
  | { step: 'closed' }
  | { step: 'menu'; id: string; anchor: Rect }
  | { step: 'confirm'; id: string };

/**
 * One screen's delete flow: ⋮ → menu → confirmation → DELETE. `onDeleted` runs
 * after the session is gone (including when it was already deleted).
 */
export function useDeleteDiagnosis({ onDeleted }: { onDeleted?: (id: string) => void } = {}) {
  const { accessToken } = useAuth();
  const { showToast } = useToast();
  const [stage, setStage] = useState<DeleteDiagnosisStage>({ step: 'closed' });
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Synchronous guard against double taps; state alone updates too late.
  const pending = useRef(new Set<string>());

  /** True while a DELETE is in flight; stable, so async handlers can ask late. */
  const isDeleting = useCallback(() => pending.current.size > 0, []);

  const openMenu = useCallback((id: string, anchor: Rect) => {
    setError(null);
    setStage({ step: 'menu', id, anchor });
  }, []);

  /** Straight to the confirmation, for screens whose ⋮ has no menu (blue Diagnoses). */
  const openConfirm = useCallback((id: string) => {
    setError(null);
    setStage({ step: 'confirm', id });
  }, []);

  const askDelete = useCallback(() => {
    setStage((current) => (current.step === 'menu' ? { step: 'confirm', id: current.id } : current));
  }, []);

  const close = useCallback(() => {
    if (pending.current.size > 0) return;
    setError(null);
    setStage({ step: 'closed' });
  }, []);

  const confirm = useCallback(async () => {
    if (stage.step !== 'confirm' || pending.current.size > 0) return;
    const { id } = stage;
    setDeleting(true);
    setError(null);
    const outcome = await runDiagnosisDeletion(id, pending.current, (target) =>
      deleteDiagnosisSession(accessToken, target),
    );
    if (outcome.status === 'duplicate') return;
    setDeleting(false);
    if (outcome.status === 'failed') {
      setError(outcome.message);
      return;
    }
    // Close before any navigation so no modal is left over the next screen.
    setStage({ step: 'closed' });
    showToast(outcome.status === 'deleted' ? DELETED_MESSAGE : ALREADY_DELETED_MESSAGE);
    onDeleted?.(id);
  }, [accessToken, onDeleted, showToast, stage]);

  return { stage, deleting, error, isDeleting, openMenu, openConfirm, askDelete, close, confirm };
}

export type DeleteDiagnosisController = ReturnType<typeof useDeleteDiagnosis>;
