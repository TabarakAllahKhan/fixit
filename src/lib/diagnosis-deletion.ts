import { ApiError } from '@/lib/api';
import { getApiErrorMessage } from '@/lib/api-error';

/*
 * Rules for deleting one diagnosis session (Penpot "Delete — 12 Flow & behaviour
 * spec"). Pure apart from the small deleted-id registry, which lets every list
 * drop a row at once, including a list response that was already in flight.
 */

export const DELETE_DIAGNOSIS_FALLBACK = 'Couldn’t delete this diagnosis. Check your connection and try again.';
export const DELETED_MESSAGE = 'Diagnosis deleted';
export const ALREADY_DELETED_MESSAGE = 'This diagnosis was already deleted';

export type DiagnosisDeletionOutcome =
  | { status: 'deleted' }
  | { status: 'already-deleted' }
  | { status: 'duplicate' }
  | { status: 'failed'; message: string };

let deletedIds: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

export function markDiagnosisDeleted(id: string): void {
  if (deletedIds.has(id)) return;
  deletedIds = new Set(deletedIds).add(id);
  listeners.forEach((listener) => listener());
}

export function getDeletedDiagnosisIds(): ReadonlySet<string> {
  return deletedIds;
}

export function isDiagnosisDeleted(id: string): boolean {
  return deletedIds.has(id);
}

export function subscribeDeletedDiagnoses(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function removeDeletedDiagnoses<T extends { id: string }>(
  items: readonly T[],
  deleted: ReadonlySet<string>,
): T[] {
  return items.filter((item) => !deleted.has(item.id));
}

/** The owner's session no longer exists (foreign and missing ids look identical). */
export function isSessionNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'SESSION_NOT_FOUND' || error.status === 404);
}

/**
 * Whether a failed open or chat action means the session was deleted. A writer
 * that loses to a delete gets 409, which also means an ordinary closed chat, so
 * a 409 is settled by reading the session again.
 */
export async function isSessionGone(error: unknown, reread: () => Promise<unknown>): Promise<boolean> {
  if (isSessionNotFound(error)) return true;
  if (!(error instanceof ApiError) || error.status !== 409) return false;
  try {
    await reread();
    return false;
  } catch (rereadError) {
    return isSessionNotFound(rereadError);
  }
}

/** Runs one DELETE per session id at a time; a 404 means it is already gone. */
export async function runDiagnosisDeletion(
  id: string,
  pending: Set<string>,
  request: (id: string) => Promise<unknown>,
): Promise<DiagnosisDeletionOutcome> {
  if (pending.has(id)) return { status: 'duplicate' };
  pending.add(id);
  try {
    await request(id);
    markDiagnosisDeleted(id);
    return { status: 'deleted' };
  } catch (error) {
    if (isSessionNotFound(error)) {
      markDiagnosisDeleted(id);
      return { status: 'already-deleted' };
    }
    return { status: 'failed', message: getApiErrorMessage(error, DELETE_DIAGNOSIS_FALLBACK) };
  } finally {
    pending.delete(id);
  }
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Gap between the "more" button and its menu. */
const MENU_OFFSET = 4;

/** Right-aligns the menu under its button, or above it when there is no room below. */
export function getMenuPosition(
  anchor: Rect,
  window: { width: number; height: number },
  menuHeight: number,
  bottomInset = 0,
): { top: number; right: number } {
  const below = anchor.y + anchor.height + MENU_OFFSET;
  const fits = below + menuHeight <= window.height - bottomInset;
  return {
    top: fits ? below : anchor.y - MENU_OFFSET - menuHeight,
    right: Math.max(window.width - (anchor.x + anchor.width), 8),
  };
}
