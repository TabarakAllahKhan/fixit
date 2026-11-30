import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import {
  getDeleteConfirmation,
  removeAppliance,
  removeApplianceDiagnoses,
  runApplianceDeletion,
  startApplianceDeletion,
  type DeleteConfirmation,
  type DeletionOutcome,
} from '@/lib/appliance-deletion';
import type { Appliance, DiagnosisSummary } from '@/types/home';

// Native secure storage is not available in the node test environment.
vi.mock('@/lib/token-storage', () => ({
  getSession: vi.fn(async () => null),
  saveSession: vi.fn(),
  clearSession: vi.fn(),
  withRefreshedTokens: vi.fn(),
}));
vi.mock('@/lib/auth-api', () => ({ refreshTokens: vi.fn() }));

function appliance(id: string, brand = 'Samsung', modelNumber: string | null = null): Appliance {
  return { id, brand, modelNumber, nickname: null, createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z' };
}

function diagnosis(id: string, applianceId: string | null): DiagnosisSummary {
  return {
    id,
    applianceId,
    applianceName: applianceId ? 'Samsung' : null,
    symptom: 'Not cooling',
    errorCode: null,
    status: 'OPEN',
    verdict: null,
    createdAt: '2026-11-02T00:00:00Z',
    updatedAt: '2026-11-02T00:00:00Z',
  };
}

describe('deleteAppliance API call', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('EXPO_PUBLIC_API_URL', 'http://api.test');
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('sends an authenticated DELETE for exactly the given appliance id', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { message: 'Appliance deleted' } }), { status: 200 }),
    );
    const { deleteAppliance } = await import('@/lib/appliance-api');

    await expect(deleteAppliance('token-1', 'abc-123')).resolves.toEqual({ message: 'Appliance deleted' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe('http://api.test/appliances/abc-123');
    expect(init.method).toBe('DELETE');
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer token-1');
  });

  it('surfaces the backend 404 (foreign or missing appliance) as APPLIANCE_NOT_FOUND', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, error: { code: 'APPLIANCE_NOT_FOUND', message: 'nope' } }), {
        status: 404,
      }),
    );
    const { deleteAppliance } = await import('@/lib/appliance-api');

    await expect(deleteAppliance('token-1', 'someone-elses')).rejects.toMatchObject({
      status: 404,
      code: 'APPLIANCE_NOT_FOUND',
    });
  });
});

describe('getDeleteConfirmation', () => {
  it('names the appliance (with model) and states the permanent consequences', () => {
    const prompt = getDeleteConfirmation(appliance('a1', 'LG', 'WM3900'));
    expect(prompt).toEqual({
      title: 'Delete LG (model WM3900)?',
      message:
        'This will permanently delete this appliance and all its diagnosis history and chats. ' +
        'This action cannot be undone.',
      confirmLabel: 'Delete appliance',
    });
  });

  it('omits the model when none was saved', () => {
    expect(getDeleteConfirmation(appliance('a1', 'Bosch')).title).toBe('Delete Bosch?');
  });
});

describe('local Home state after a delete', () => {
  it('removes only the deleted appliance', () => {
    const items = [appliance('a1'), appliance('a2'), appliance('a3')];
    expect(removeAppliance(items, 'a2').map((item) => item.id)).toEqual(['a1', 'a3']);
  });

  it('removes the appliance’s diagnoses and leaves every other diagnosis untouched', () => {
    const sessions = [diagnosis('d1', 'a1'), diagnosis('d2', 'a2'), diagnosis('d3', null), diagnosis('d4', 'a1')];
    const next = removeApplianceDiagnoses(sessions, 'a1');

    expect(next.map((item) => item.id)).toEqual(['d2', 'd3']);
    expect(next[0]).toBe(sessions[1]);
    expect(next[1]).toBe(sessions[2]);
  });
});

describe('runApplianceDeletion', () => {
  it('deletes the requested id and clears the pending guard', async () => {
    const pending = new Set<string>();
    const request = vi.fn(async () => ({ message: 'Appliance deleted' }));

    await expect(runApplianceDeletion('a1', pending, request)).resolves.toEqual({ status: 'deleted' });
    expect(request).toHaveBeenCalledWith('a1');
    expect(pending.size).toBe(0);
  });

  it('ignores a duplicate request while the first is in flight', async () => {
    const pending = new Set<string>();
    let finish!: () => void;
    const request = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));

    const first = runApplianceDeletion('a1', pending, request);
    await expect(runApplianceDeletion('a1', pending, request)).resolves.toEqual({ status: 'duplicate' });
    finish();
    await expect(first).resolves.toEqual({ status: 'deleted' });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('reports a friendly message on failure so the appliance is kept', async () => {
    const pending = new Set<string>();
    const request = vi.fn(async () => {
      throw new ApiError(0, 'NETWORK_ERROR', 'Network request failed');
    });

    const outcome = await runApplianceDeletion('a1', pending, request);
    expect(outcome).toEqual({
      status: 'failed',
      message: 'Unable to reach Fix-It right now. Check your connection and try again.',
    });
    expect(pending.size).toBe(0);
  });

  it('treats a 404 for a listed appliance as already deleted', async () => {
    const request = vi.fn(async () => {
      throw new ApiError(404, 'APPLIANCE_NOT_FOUND', 'Appliance not found');
    });
    await expect(runApplianceDeletion('a1', new Set(), request)).resolves.toEqual({ status: 'deleted' });
  });
});

describe('startApplianceDeletion flow', () => {
  it('does not delete when the user cancels', async () => {
    const remove = vi.fn<(id: string) => Promise<DeletionOutcome>>();
    const onFailure = vi.fn();

    const result = await startApplianceDeletion(appliance('a1'), { confirm: async () => false, remove, onFailure });

    expect(result).toEqual({ status: 'cancelled' });
    expect(remove).not.toHaveBeenCalled();
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('asks with the appliance name, then deletes the correct id on confirm', async () => {
    const confirm = vi.fn(async (_prompt: DeleteConfirmation) => true);
    const remove = vi.fn(async (): Promise<DeletionOutcome> => ({ status: 'deleted' }));

    const result = await startApplianceDeletion(appliance('a7', 'Whirlpool'), { confirm, remove, onFailure: vi.fn() });

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]![0].title).toBe('Delete Whirlpool?');
    expect(remove).toHaveBeenCalledWith('a7');
    expect(result).toEqual({ status: 'deleted' });
  });

  it('offers a retry on failure that repeats the delete without asking again', async () => {
    const confirm = vi.fn(async () => true);
    const remove = vi
      .fn<(id: string) => Promise<DeletionOutcome>>()
      .mockResolvedValueOnce({ status: 'failed', message: 'Fix-It is having trouble right now.' })
      .mockResolvedValueOnce({ status: 'deleted' });
    let retry: (() => void) | undefined;
    const onFailure = vi.fn((_message: string, again: () => void) => {
      retry = again;
    });

    const result = await startApplianceDeletion(appliance('a1'), { confirm, remove, onFailure });
    expect(result).toEqual({ status: 'failed', message: 'Fix-It is having trouble right now.' });
    expect(onFailure).toHaveBeenCalledWith('Fix-It is having trouble right now.', expect.any(Function));

    retry!();
    await vi.waitFor(() => expect(remove).toHaveBeenCalledTimes(2));
    expect(remove).toHaveBeenLastCalledWith('a1');
    expect(confirm).toHaveBeenCalledTimes(1);
  });
});
