import { prisma } from '../config/prisma.js';
import { Prisma } from '../generated/prisma/client.js';
import { HttpError } from '../utils/httpError.js';
import type { AdminListReportsQuery, AdminLoginInput } from '../validators/admin.validator.js';
import { signAdminToken } from './adminToken.service.js';
import { hashPassword, verifyPassword } from './password.service.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Compared against when the email is unknown, so an unknown account costs the
// same bcrypt work as a wrong password. Built once, on first use.
let dummyHash: Promise<string> | undefined;

function invalidCredentials(): HttpError {
  return new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
}

export type AdminLoginResult = {
  admin: { id: string; email: string };
  accessToken: string;
  expiresInSeconds: number;
};

export async function loginAdmin(input: AdminLoginInput, ttlSeconds: number): Promise<AdminLoginResult> {
  const admin = await prisma.admin.findUnique({ where: { email: input.email } });

  if (!admin) {
    dummyHash ??= hashPassword('not-a-real-admin-password');
    await verifyPassword(input.password, await dummyHash);
    throw invalidCredentials();
  }

  if (!(await verifyPassword(input.password, admin.passwordHash))) {
    throw invalidCredentials();
  }

  return {
    admin: { id: admin.id, email: admin.email },
    accessToken: signAdminToken(admin.id, admin.tokenVersion),
    expiresInSeconds: ttlSeconds,
  };
}

// Bumping tokenVersion revokes every access token issued to this admin.
export async function logoutAdmin(adminId: string): Promise<void> {
  await prisma.admin.updateMany({
    where: { id: adminId },
    data: { tokenVersion: { increment: 1 } },
  });
}

const reportListSelect = {
  id: true,
  createdAt: true,
  updatedAt: true,
  status: true,
  reason: true,
  sessionId: true,
  messageId: true,
  user: { select: { id: true, email: true, username: true } },
} satisfies Prisma.AiResponseReportSelect;

function buildWhere(query: AdminListReportsQuery): Prisma.AiResponseReportWhereInput {
  const where: Prisma.AiResponseReportWhereInput = {};
  if (query.status) where.status = query.status;
  if (query.reason) where.reason = query.reason;

  if (query.q) {
    where.OR = UUID_PATTERN.test(query.q)
      ? [{ id: query.q.toLowerCase() }, { sessionId: query.q.toLowerCase() }, { messageId: query.q.toLowerCase() }]
      : [
          { user: { email: { contains: query.q, mode: 'insensitive' } } },
          { user: { username: { contains: query.q, mode: 'insensitive' } } },
        ];
  }

  return where;
}

export async function listReports(query: AdminListReportsQuery) {
  const where = buildWhere(query);
  const direction = query.sort === 'oldest' ? 'asc' : 'desc';

  const [total, items] = await prisma.$transaction([
    prisma.aiResponseReport.count({ where }),
    prisma.aiResponseReport.findMany({
      where,
      select: reportListSelect,
      // id breaks ties so pages never repeat or skip rows with equal timestamps.
      orderBy: [{ createdAt: direction }, { id: direction }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    items,
    page: query.page,
    limit: query.limit,
    total,
    totalPages: Math.ceil(total / query.limit),
  };
}

function reportNotFound(): HttpError {
  return new HttpError(404, 'REPORT_NOT_FOUND', 'Report not found');
}

export async function getReport(id: string) {
  const report = await prisma.aiResponseReport.findUnique({
    where: { id },
    select: {
      id: true,
      createdAt: true,
      updatedAt: true,
      status: true,
      reason: true,
      comment: true,
      user: { select: { id: true, email: true, username: true } },
      message: { select: { id: true, content: true, createdAt: true } },
      userMessage: { select: { id: true, content: true, createdAt: true } },
      session: {
        select: {
          id: true,
          status: true,
          verdict: true,
          symptom: true,
          errorCode: true,
          createdAt: true,
          appliance: { select: { id: true, brand: true, modelNumber: true } },
        },
      },
    },
  });

  if (!report) throw reportNotFound();

  const { message, userMessage, ...rest } = report;
  return { ...rest, aiMessage: message, userMessage };
}

export async function updateReportStatus(id: string, status: AdminListReportsQuery['status'] & string) {
  try {
    return await prisma.aiResponseReport.update({
      where: { id },
      data: { status },
      select: reportListSelect,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      throw reportNotFound();
    }
    throw error;
  }
}
