import { prisma } from '../config/prisma.js';
import { Prisma } from '../generated/prisma/client.js';
import {
  applianceDtoSelect,
  toApplianceDto,
  type ApplianceDto,
  type PaginatedApplianceDto,
} from '../types/appliance.dto.js';
import { toPaginatedDto } from '../types/diagnosis.dto.js';
import { HttpError } from '../utils/httpError.js';
import { inferApplianceKind, type ApplianceKind } from './appliance-kind.js';
import type {
  ApplianceIdParam,
  CreateApplianceInput,
  ListAppliancesQuery,
} from '../validators/appliance.validator.js';

// Zod's transform on the optional text fields makes their inferred keys
// required-but-possibly-undefined. These shapes describe what callers actually
// supply and stay structurally satisfied by the approved validated inputs.
type ApplianceInput = Pick<CreateApplianceInput, 'brand'> &
  Partial<Pick<CreateApplianceInput, 'modelNumber'>>;
type AppliancePatch = Partial<ApplianceInput>;

function applianceNotFound(): HttpError {
  return new HttpError(404, 'APPLIANCE_NOT_FOUND', 'Appliance not found');
}

// A conditional Prisma write reports an ownership or lookup miss as P2025. Map
// it to the same client-safe 404 as a missing row so foreign ids cannot be
// distinguished from nonexistent ones.
function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
}

export async function createAppliance(userId: string, input: ApplianceInput): Promise<ApplianceDto> {
  // Copy only the validated editable fields. The owner comes from the verified
  // token, never from the request body, and no raw record leaves this service.
  const created = await prisma.appliance.create({
    data: {
      userId,
      brand: input.brand,
      modelNumber: input.modelNumber ?? null,
    },
    select: applianceDtoSelect,
  });

  return toApplianceDto(created);
}

export async function listAppliances(userId: string, query: ListAppliancesQuery): Promise<PaginatedApplianceDto> {
  const { page, limit } = query;
  const skip = (page - 1) * limit;

  const [appliances, total] = await prisma.$transaction(async (tx) => {
    const rows = await tx.appliance.findMany({
      where: { userId },
      select: applianceDtoSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit,
    });
    const count = await tx.appliance.count({ where: { userId } });
    return [rows, count] as const;
  });

  return toPaginatedDto(appliances.map(toApplianceDto), total, page, limit);
}

// Bounds on what is read to guess the picture: the machine is named early in a chat.
const KIND_SESSION_LIMIT = 5;
const KIND_MESSAGE_LIMIT = 10;

// The picture is decoration, so a failed read must not fail the appliance request.
async function readApplianceKind(userId: string, applianceId: string): Promise<ApplianceKind | null> {
  try {
    const sessions = await prisma.diagnosisSession.findMany({
      where: { applianceId, userId },
      orderBy: { updatedAt: 'desc' },
      take: KIND_SESSION_LIMIT,
      select: {
        symptom: true,
        messages: { orderBy: { createdAt: 'asc' }, take: KIND_MESSAGE_LIMIT, select: { role: true, content: true } },
      },
    });
    return inferApplianceKind(sessions);
  } catch {
    return null;
  }
}

export async function getApplianceById(
  userId: string,
  params: ApplianceIdParam,
): Promise<ApplianceDto & { applianceKind?: ApplianceKind | null }> {
  // A nonexistent id and someone else's appliance share one response so this
  // lookup cannot be used to enumerate other users' appliances.
  const appliance = await prisma.appliance.findFirst({
    where: { id: params.id, userId },
    select: applianceDtoSelect,
  });

  if (!appliance) {
    throw applianceNotFound();
  }

  return { ...toApplianceDto(appliance), applianceKind: await readApplianceKind(userId, params.id) };
}

export async function updateAppliance(
  userId: string,
  params: ApplianceIdParam,
  input: AppliancePatch,
): Promise<ApplianceDto> {
  // Undefined means "not supplied" and is left out of the write so the column
  // is preserved; null is an explicit clear. Unknown/server-managed keys are
  // never copied, so they cannot reach Prisma even if validation is bypassed.
  const data: AppliancePatch = {};
  if (input.brand !== undefined) data.brand = input.brand;
  if (input.modelNumber !== undefined) data.modelNumber = input.modelNumber;

  try {
    // id is unique and userId is an additional filter on the same conditional
    // write, so the row being updated must already belong to the caller. No
    // separate lookup/transaction is needed to prevent a cross-owner write.
    const updated = await prisma.appliance.update({
      where: { id: params.id, userId },
      data,
      select: applianceDtoSelect,
    });

    return toApplianceDto(updated);
  } catch (error) {
    if (isRecordNotFound(error)) {
      throw applianceNotFound();
    }
    throw error;
  }
}

/**
 * Permanently deletes an owned appliance together with its entire diagnosis
 * history (product decision 2026-11-30: a deleted appliance must not leave
 * orphaned chats behind). Everything happens in one transaction: any failure
 * rolls back the whole delete, and the caller only sees success afterwards.
 *
 * Records removed, all scoped to this owner and appliance:
 * - Message rows of the appliance's sessions (the only model that references
 *   DiagnosisSession). Deleted explicitly rather than relying on the FK cascade.
 * - DiagnosisSession rows with this applianceId.
 * - The Appliance row.
 * Nothing shared is touched: ErrorCode/knowledge rows referenced *by* a
 * session are reference data, and other appliances' sessions are untouched.
 */
export async function deleteAppliance(userId: string, params: ApplianceIdParam): Promise<void> {
  try {
    await prisma.$transaction(async (tx) => {
      // Ownership check + row lock. FOR UPDATE conflicts with the FK share lock
      // taken by a concurrent session INSERT for this appliance, so no new
      // session can appear between the deletes below and be orphaned by the
      // DiagnosisSession.applianceId ON DELETE SET NULL rule.
      const owned = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Appliance"
        WHERE "id" = ${params.id}::uuid AND "userId" = ${userId}::uuid
        FOR UPDATE
      `;
      if (owned.length === 0) {
        throw applianceNotFound();
      }

      const sessions = { applianceId: params.id, userId };
      await tx.message.deleteMany({ where: { session: sessions } });
      await tx.diagnosisSession.deleteMany({ where: sessions });
      await tx.appliance.delete({ where: { id: params.id, userId } });
    });
  } catch (error) {
    if (isRecordNotFound(error)) {
      throw applianceNotFound();
    }
    throw error;
  }
}
