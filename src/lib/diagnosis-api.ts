import { authenticatedRequest } from '@/lib/authenticated-api';
import { normalizeCreateDiagnosis } from '@/lib/diagnosis-validation';
import type { CreateDiagnosisInput } from '@/types/diagnosis';
import type { DiagnosisSession } from '@/types/home';

/**
 * Starts a diagnosis session (POST /diagnosis) with inline brand
 * identification. The backend saves a new owned appliance and the session in
 * one transaction; it makes no AI call at creation. Manual entry and the
 * future sticker-scan review both submit through this function.
 */
export function createDiagnosisSession(
  accessToken: string | null,
  input: CreateDiagnosisInput,
): Promise<DiagnosisSession> {
  return authenticatedRequest<DiagnosisSession>(
    '/diagnosis',
    { method: 'POST', body: normalizeCreateDiagnosis(input) },
    accessToken,
  );
}
