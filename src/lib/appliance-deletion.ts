import { ApiError } from '@/lib/api';
import { getApiErrorMessage } from '@/lib/api-error';
import type { Appliance, DiagnosisSummary } from '@/types/home';

const DELETE_FALLBACK = 'Couldn’t delete this appliance. Please try again.';

export interface DeleteConfirmation {
  title: string;
  message: string;
  confirmLabel: string;
}

export type DeletionOutcome =
  | { status: 'deleted' }
  | { status: 'duplicate' }
  | { status: 'failed'; message: string };

export function describeAppliance(appliance: Pick<Appliance, 'brand' | 'modelNumber' | 'nickname'>): string {
  const name = appliance.nickname?.trim() || appliance.brand.trim() || 'this appliance';
  const model = appliance.modelNumber?.trim();
  return model ? `${name} (model ${model})` : name;
}

/** Names the exact appliance and states that its whole history goes with it. */
export function getDeleteConfirmation(appliance: Appliance): DeleteConfirmation {
  return {
    title: `Delete ${describeAppliance(appliance)}?`,
    message:
      'This will permanently delete this appliance and all its diagnosis history and chats. ' +
      'This action cannot be undone.',
    confirmLabel: 'Delete appliance',
  };
}

export function removeAppliance(appliances: readonly Appliance[], id: string): Appliance[] {
  return appliances.filter((appliance) => appliance.id !== id);
}

/**
 * Mirrors the backend delete locally: the appliance's diagnoses (and their
 * chats) are gone too, while every other diagnosis is left exactly as it was.
 */
export function removeApplianceDiagnoses(
  diagnoses: readonly DiagnosisSummary[],
  id: string,
): DiagnosisSummary[] {
  return diagnoses.filter((session) => session.applianceId !== id);
}

/** A 404 for the caller's own listed appliance means it is already gone. */
function isAlreadyDeleted(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'APPLIANCE_NOT_FOUND' || error.status === 404);
}

/**
 * Runs one DELETE per appliance id at a time. `pending` is shared across calls
 * so a second tap (or a retry racing the first request) is ignored.
 */
export async function runApplianceDeletion(
  id: string,
  pending: Set<string>,
  request: (id: string) => Promise<unknown>,
): Promise<DeletionOutcome> {
  if (pending.has(id)) return { status: 'duplicate' };
  pending.add(id);
  try {
    await request(id);
    return { status: 'deleted' };
  } catch (error) {
    if (isAlreadyDeleted(error)) return { status: 'deleted' };
    return { status: 'failed', message: getApiErrorMessage(error, DELETE_FALLBACK) };
  } finally {
    pending.delete(id);
  }
}

export interface DeletionFlowDeps {
  /** Resolves true only when the user explicitly confirms. */
  confirm: (prompt: DeleteConfirmation) => Promise<boolean>;
  remove: (id: string) => Promise<DeletionOutcome>;
  /** Shows the failure; `retry` repeats the request without asking again. */
  onFailure: (message: string, retry: () => void) => void;
}

/** Confirm → delete → on failure offer a retry. Never deletes without confirmation. */
export async function startApplianceDeletion(
  appliance: Appliance,
  deps: DeletionFlowDeps,
): Promise<DeletionOutcome | { status: 'cancelled' }> {
  const confirmed = await deps.confirm(getDeleteConfirmation(appliance));
  if (!confirmed) return { status: 'cancelled' };

  const attempt = async (): Promise<DeletionOutcome> => {
    const outcome = await deps.remove(appliance.id);
    if (outcome.status === 'failed') {
      deps.onFailure(outcome.message, () => void attempt());
    }
    return outcome;
  };
  return attempt();
}
