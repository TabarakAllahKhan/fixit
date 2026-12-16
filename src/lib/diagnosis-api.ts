import { authenticatedRequest } from '@/lib/authenticated-api';
import { normalizeCreateDiagnosis } from '@/lib/diagnosis-validation';
import type { CreateDiagnosisRequest, DiagnosisTurn } from '@/types/diagnosis';
import type { DiagnosisMessage, DiagnosisSession, Paginated } from '@/types/home';

function sessionPath(sessionId: string, suffix = ''): string {
  return `/diagnosis/${encodeURIComponent(sessionId)}${suffix}`;
}

/**
 * Starts a diagnosis session (POST /diagnosis) with inline brand
 * identification. The backend saves a new owned appliance, the session and the
 * initial USER message (brand, model, error code, symptoms) in one
 * transaction; it makes no AI call at creation. Manual entry and the sticker
 * review both submit through this function.
 */
export function createDiagnosisSession(
  accessToken: string | null,
  input: CreateDiagnosisRequest,
): Promise<DiagnosisSession> {
  return authenticatedRequest<DiagnosisSession>(
    '/diagnosis',
    { method: 'POST', body: normalizeCreateDiagnosis(input) },
    accessToken,
  );
}

export const APPLIANCE_HISTORY_PAGE_SIZE = 20;
export const APPLIANCE_RECENT_LIMIT = 5;

/**
 * One page of a saved appliance's diagnosis sessions, most recent activity
 * first (GET /diagnosis?applianceId&sort=updated). Summaries only: messages are
 * never loaded here. A missing or foreign appliance is a 404 APPLIANCE_NOT_FOUND.
 */
export function listApplianceDiagnoses(
  accessToken: string | null,
  applianceId: string,
  { page = 1, limit = APPLIANCE_HISTORY_PAGE_SIZE }: { page?: number; limit?: number } = {},
): Promise<Paginated<DiagnosisSession>> {
  const query = `applianceId=${encodeURIComponent(applianceId)}&sort=updated&page=${page}&limit=${limit}`;
  return authenticatedRequest<Paginated<DiagnosisSession>>(`/diagnosis?${query}`, { method: 'GET' }, accessToken);
}

// The backend's page cap; ten pages (1,000 sessions) bounds one screen load.
const ACTIVITY_PAGE_SIZE = 100;
const MAX_ACTIVITY_PAGES = 10;

/** The user's diagnosis sessions across all appliances, most recent activity first. */
export async function listAllDiagnoses(accessToken: string | null): Promise<DiagnosisSession[]> {
  const sessions: DiagnosisSession[] = [];
  for (let page = 1; page <= MAX_ACTIVITY_PAGES; page += 1) {
    const result = await authenticatedRequest<Paginated<DiagnosisSession>>(
      `/diagnosis?sort=updated&page=${page}&limit=${ACTIVITY_PAGE_SIZE}`,
      { method: 'GET' },
      accessToken,
    );
    sessions.push(...result.items);
    if (page >= result.totalPages) break;
  }
  // Offset paging over `updatedAt` can repeat a session that moved between pages.
  return [...new Map(sessions.map((session) => [session.id, session])).values()];
}

/** Permanently deletes one owned session and its messages (never the appliance). */
export function deleteDiagnosisSession(accessToken: string | null, sessionId: string): Promise<{ message: string }> {
  return authenticatedRequest<{ message: string }>(sessionPath(sessionId), { method: 'DELETE' }, accessToken);
}

export function getDiagnosisSession(accessToken: string | null, sessionId: string): Promise<DiagnosisSession> {
  return authenticatedRequest<DiagnosisSession>(sessionPath(sessionId), { method: 'GET' }, accessToken);
}

// Conversations are short; a bounded number of pages keeps one load cheap.
const MESSAGE_PAGE_SIZE = 100;
const MAX_MESSAGE_PAGES = 5;

/** All persisted messages of a session, oldest first. */
export async function listAllDiagnosisMessages(
  accessToken: string | null,
  sessionId: string,
): Promise<DiagnosisMessage[]> {
  const messages: DiagnosisMessage[] = [];
  for (let page = 1; page <= MAX_MESSAGE_PAGES; page += 1) {
    const result = await authenticatedRequest<Paginated<DiagnosisMessage>>(
      sessionPath(sessionId, `/messages?page=${page}&limit=${MESSAGE_PAGE_SIZE}`),
      { method: 'GET' },
      accessToken,
    );
    messages.push(...result.items);
    if (page >= result.totalPages) break;
  }
  return messages;
}

/**
 * Generates (or returns the already stored) first AI reply to the initial
 * USER message. Idempotent on the server, so retries and remounts are safe.
 */
export function requestInitialReply(accessToken: string | null, sessionId: string): Promise<DiagnosisTurn> {
  return authenticatedRequest<DiagnosisTurn>(sessionPath(sessionId, '/initial-reply'), { method: 'POST' }, accessToken);
}

/**
 * Sends a follow-up message. Reuse the same `requestId` when retrying the same
 * message: the backend then returns the stored turn instead of a duplicate.
 */
export function sendDiagnosisMessage(
  accessToken: string | null,
  sessionId: string,
  requestId: string,
  content: string,
): Promise<DiagnosisTurn> {
  return authenticatedRequest<DiagnosisTurn>(
    sessionPath(sessionId, '/messages'),
    { method: 'POST', body: { requestId, content: content.trim() } },
    accessToken,
  );
}

/**
 * Completes the session as FIXED with the challenge from `progress.fixChallenge`
 * (POST /diagnosis/:id/confirm). The server validates it; it works once.
 */
export function confirmDiagnosisFix(
  accessToken: string | null,
  sessionId: string,
  challengeId: string,
): Promise<DiagnosisSession> {
  return authenticatedRequest<DiagnosisSession>(
    sessionPath(sessionId, '/confirm'),
    { method: 'POST', body: { challengeId } },
    accessToken,
  );
}
