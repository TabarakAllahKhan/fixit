import { prisma } from '../config/prisma.js';
import {
  sessionDtoSelect,
  toPaginatedDto,
  toSessionDto,
  type PaginatedDto,
  type SessionDto,
} from '../types/diagnosis.dto.js';
import { MessageRole } from '../generated/prisma/client.js';
import { HttpError } from '../utils/httpError.js';
import type { CreateSessionInput, ListSessionsQuery, SessionIdParam } from '../validators/diagnosis.validator.js';

type IntakeAppliance = { brand: string; modelNumber: string | null };

// The first conversation turn reads like the user wrote it: the appliance
// identity, the optional error code and the problem, omitting absent optional
// fields. It is display/conversation text only. Brand and model stay in the
// structured appliance row (identity resolution always prefers that row), and
// the separately persisted session.errorCode / symptom remain the lookup clues;
// none of them is ever reconstructed from this message.
export function initialMessageContent(appliance: IntakeAppliance, input: CreateSessionInput): string {
  const identity = appliance.modelNumber ? `${appliance.brand}, model ${appliance.modelNumber}` : appliance.brand;
  return [identity, input.errorCode ? `Error code: ${input.errorCode}` : null, input.symptom]
    .filter((part): part is string => Boolean(part))
    .join('\n');
}

export async function createSession(userId: string, input: CreateSessionInput): Promise<SessionDto> {
  // Ownership, appliance creation (inline path), session creation and the
  // initial message must all succeed or none of them may be persisted.
  // userId always comes from the verified token, never from the request.
  const session = await prisma.$transaction(async (tx) => {
    let applianceId: string;
    let identity: IntakeAppliance;

    if (input.applianceId) {
      const appliance = await tx.appliance.findFirst({
        where: { id: input.applianceId, userId },
        select: { id: true, brand: true, modelNumber: true },
      });

      if (!appliance) {
        throw new HttpError(404, 'APPLIANCE_NOT_FOUND', 'Appliance not found');
      }
      applianceId = appliance.id;
      identity = { brand: appliance.brand, modelNumber: appliance.modelNumber };
    } else {
      // Validation guarantees a brand on this path. The defensive check keeps
      // a direct service caller from creating an unidentified appliance.
      if (!input.brand) {
        throw new HttpError(400, 'VALIDATION_ERROR', 'A saved appliance or brand is required');
      }
      const appliance = await tx.appliance.create({
        data: {
          userId,
          brand: input.brand,
          modelNumber: input.modelNumber ?? null,
        },
        select: { id: true },
      });
      applianceId = appliance.id;
      identity = { brand: input.brand, modelNumber: input.modelNumber ?? null };
    }

    const created = await tx.diagnosisSession.create({
      data: {
        userId,
        applianceId,
        symptom: input.symptom,
        errorCode: input.errorCode ?? null,
      },
      select: sessionDtoSelect,
    });

    await tx.message.create({
      data: {
        sessionId: created.id,
        role: MessageRole.USER,
        content: initialMessageContent(identity, input),
      },
    });

    return created;
  });

  return toSessionDto(session);
}

export async function listSessions(userId: string, query: ListSessionsQuery): Promise<PaginatedDto<SessionDto>> {
  const { page, limit, applianceId, sort } = query;
  const skip = (page - 1) * limit;
  const orderBy =
    sort === 'updated'
      ? [{ updatedAt: 'desc' as const }, { id: 'desc' as const }]
      : [{ createdAt: 'desc' as const }, { id: 'desc' as const }];

  const [sessions, total] = await prisma.$transaction(async (tx) => {
    if (applianceId) {
      // A missing and a foreign appliance share one 404 (no enumeration).
      const owned = await tx.appliance.findFirst({ where: { id: applianceId, userId }, select: { id: true } });
      if (!owned) {
        throw new HttpError(404, 'APPLIANCE_NOT_FOUND', 'Appliance not found');
      }
    }
    const where = applianceId ? { userId, applianceId } : { userId };
    const rows = await tx.diagnosisSession.findMany({
      where,
      select: sessionDtoSelect,
      orderBy,
      skip,
      take: limit,
    });
    const count = await tx.diagnosisSession.count({ where });
    return [rows, count] as const;
  });

  return toPaginatedDto(sessions.map(toSessionDto), total, page, limit);
}

export async function getSessionById(userId: string, params: SessionIdParam): Promise<SessionDto> {
  // A nonexistent id and someone else's session intentionally share one
  // response so the endpoint cannot be used to enumerate sessions.
  const session = await prisma.diagnosisSession.findFirst({
    where: { id: params.id, userId },
    select: sessionDtoSelect,
  });

  if (!session) {
    throw new HttpError(404, 'SESSION_NOT_FOUND', 'Diagnosis session not found');
  }

  return toSessionDto(session);
}
