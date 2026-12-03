import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest } from '@/lib/api';
import { refreshTokens } from '@/lib/auth-api';
import { authenticatedRequest } from '@/lib/authenticated-api';
import { clearSession, getSession } from '@/lib/token-storage';

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiRequest: vi.fn(),
}));
vi.mock('@/lib/auth-api', () => ({ refreshTokens: vi.fn() }));
vi.mock('@/lib/token-storage', () => ({
  getSession: vi.fn(),
  saveSession: vi.fn(),
  clearSession: vi.fn(),
  withRefreshedTokens: (session: object, tokens: object) => ({ ...session, tokens }),
}));

const send = vi.mocked(apiRequest);
const refresh = vi.mocked(refreshTokens);

const request = () => authenticatedRequest('/auth/change-password', { method: 'POST' }, 'old-access');
const rejection = (code: string) => new ApiError(401, code, 'x');

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({
    tokens: { accessToken: 'old-access', refreshToken: 'refresh' },
  } as Awaited<ReturnType<typeof getSession>>);
  refresh.mockResolvedValue({ accessToken: 'new-access' } as Awaited<ReturnType<typeof refreshTokens>>);
});

describe('authenticatedRequest on 401', () => {
  it('surfaces a wrong current password without refreshing, retrying or signing out', async () => {
    send.mockRejectedValue(rejection('INVALID_CREDENTIALS'));

    await expect(request()).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(send).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
    expect(clearSession).not.toHaveBeenCalled();
  });

  it('refreshes and retries once for an expired access token', async () => {
    send.mockRejectedValueOnce(rejection('UNAUTHORIZED')).mockResolvedValueOnce({ ok: true });

    await expect(request()).resolves.toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][1]).toMatchObject({ accessToken: 'new-access' });
  });

  it('reports a wrong password found on the retry after a refresh', async () => {
    send.mockRejectedValueOnce(rejection('UNAUTHORIZED')).mockRejectedValueOnce(rejection('INVALID_CREDENTIALS'));

    await expect(request()).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(send).toHaveBeenCalledTimes(2);
    expect(clearSession).not.toHaveBeenCalled();
  });
});
