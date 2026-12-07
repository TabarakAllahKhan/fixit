import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { deleteDiagnosisSession } from '@/lib/diagnosis-api';
import {
  getDeletedDiagnosisIds,
  getMenuPosition,
  isDiagnosisDeleted,
  isSessionGone,
  removeDeletedDiagnoses,
  runDiagnosisDeletion,
  subscribeDeletedDiagnoses,
} from '@/lib/diagnosis-deletion';

const request = vi.fn();
vi.mock('@/lib/authenticated-api', () => ({
  authenticatedRequest: (...args: unknown[]) => request(...args),
}));

const notFound = () => new ApiError(404, 'SESSION_NOT_FOUND', 'Session not found');
const conflict = () => new ApiError(409, 'SESSION_CLOSED', 'Session closed');

beforeEach(() => request.mockReset());

describe('deleteDiagnosisSession', () => {
  it('sends an authenticated DELETE for that session only', async () => {
    request.mockResolvedValue({ message: 'Diagnosis deleted' });
    await deleteDiagnosisSession('token', 'a/b');
    expect(request).toHaveBeenCalledWith('/diagnosis/a%2Fb', { method: 'DELETE' }, 'token');
  });
});

describe('runDiagnosisDeletion', () => {
  it('records the id and notifies lists after a confirmed delete', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeDeletedDiagnoses(listener);
    const outcome = await runDiagnosisDeletion('ok', new Set(), async () => undefined);
    unsubscribe();
    expect(outcome).toEqual({ status: 'deleted' });
    expect(isDiagnosisDeleted('ok')).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('treats a 404 as already deleted', async () => {
    const outcome = await runDiagnosisDeletion('gone', new Set(), async () => {
      throw notFound();
    });
    expect(outcome).toEqual({ status: 'already-deleted' });
    expect(isDiagnosisDeleted('gone')).toBe(true);
  });

  it('keeps the session when the delete fails, and allows a retry', async () => {
    const pending = new Set<string>();
    const outcome = await runDiagnosisDeletion('kept', pending, async () => {
      throw new ApiError(500, 'INTERNAL_ERROR', 'boom');
    });
    expect(outcome.status).toBe('failed');
    expect(isDiagnosisDeleted('kept')).toBe(false);
    expect(pending.size).toBe(0);
  });

  it('ignores a second call while one is in flight', async () => {
    const send = vi.fn(async () => undefined);
    const outcome = await runDiagnosisDeletion('busy', new Set(['busy']), send);
    expect(outcome).toEqual({ status: 'duplicate' });
    expect(send).not.toHaveBeenCalled();
  });
});

describe('removeDeletedDiagnoses', () => {
  it('drops only deleted rows', async () => {
    await runDiagnosisDeletion('row-2', new Set(), async () => undefined);
    const rows = [{ id: 'row-1' }, { id: 'row-2' }, { id: 'row-3' }];
    expect(removeDeletedDiagnoses(rows, getDeletedDiagnosisIds())).toEqual([{ id: 'row-1' }, { id: 'row-3' }]);
  });
});

describe('isSessionGone', () => {
  it('is true for a 404 without reading again', async () => {
    const reread = vi.fn();
    expect(await isSessionGone(notFound(), reread)).toBe(true);
    expect(reread).not.toHaveBeenCalled();
  });

  it('settles a 409 by reading the session again', async () => {
    expect(await isSessionGone(conflict(), async () => Promise.reject(notFound()))).toBe(true);
    expect(await isSessionGone(conflict(), async () => ({ status: 'COMPLETED' }))).toBe(false);
  });

  it('does not report a deletion when the re-read fails for another reason', async () => {
    const offline = async () => Promise.reject(new ApiError(0, 'NETWORK_ERROR', 'offline'));
    expect(await isSessionGone(conflict(), offline)).toBe(false);
    expect(await isSessionGone(new ApiError(500, 'INTERNAL_ERROR', 'boom'), vi.fn())).toBe(false);
  });
});

describe('getMenuPosition', () => {
  const window = { width: 375, height: 812 };

  it('sits under the button, right-aligned', () => {
    expect(getMenuPosition({ x: 299, y: 230, width: 44, height: 44 }, window, 64)).toEqual({ top: 278, right: 32 });
  });

  it('flips above a button near the bottom', () => {
    expect(getMenuPosition({ x: 299, y: 740, width: 44, height: 44 }, window, 64, 24)).toEqual({
      top: 672,
      right: 32,
    });
  });
});
