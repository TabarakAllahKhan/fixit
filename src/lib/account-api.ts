import { authenticatedRequest } from '@/lib/authenticated-api';
import type { DiagnosisSession, Paginated } from '@/types/home';

/** Revokes every refresh token on success; the caller must then sign out locally. */
export function changePassword(
  accessToken: string | null,
  input: { currentPassword: string; newPassword: string },
): Promise<{ message: string }> {
  return authenticatedRequest<{ message: string }>(
    '/auth/change-password',
    { method: 'POST', body: input },
    accessToken,
  );
}

/** The user's diagnosis session count; one item keeps the response small. */
export async function countDiagnosisSessions(accessToken: string | null): Promise<number> {
  const page = await authenticatedRequest<Paginated<DiagnosisSession>>(
    '/diagnosis?page=1&limit=1',
    { method: 'GET' },
    accessToken,
  );
  return page.total;
}
