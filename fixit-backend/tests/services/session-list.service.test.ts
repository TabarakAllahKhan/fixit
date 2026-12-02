import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../src/utils/httpError.js';
import { listSessionsQuerySchema } from '../../src/validators/diagnosis.validator.js';

const { prisma } = vi.hoisted(() => ({
  prisma: {
    appliance: { findFirst: vi.fn() },
    diagnosisSession: { findMany: vi.fn(), count: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock('../../src/config/prisma.js', () => ({ prisma }));

import { listSessions } from '../../src/services/session.service.js';

const userId = '00000000-0000-4000-8000-0000000000a1';
const applianceId = '00000000-0000-4000-8000-0000000000b1';
const at = new Date('2026-12-02T00:00:00.000Z');

function row(id: string) {
  return {
    id,
    applianceId,
    symptom: 'Not draining',
    errorCode: null,
    status: 'OPEN',
    verdict: null,
    createdAt: at,
    updatedAt: at,
  };
}

const parse = (query: Record<string, string> = {}) => listSessionsQuerySchema.parse(query);

beforeEach(() => {
  vi.resetAllMocks();
  prisma.$transaction.mockImplementation(async (callback: (tx: typeof prisma) => unknown) => callback(prisma));
  prisma.appliance.findFirst.mockResolvedValue({ id: applianceId });
  prisma.diagnosisSession.findMany.mockResolvedValue([row('s1')]);
  prisma.diagnosisSession.count.mockResolvedValue(1);
});

describe('listSessionsQuerySchema', () => {
  it('keeps the defaults: page 1, limit 20, created order, no appliance filter', () => {
    expect(parse()).toEqual({ page: 1, limit: 20, sort: 'created' });
  });

  it('accepts a UUID applianceId and sort=updated', () => {
    expect(parse({ applianceId, sort: 'updated', page: '2', limit: '20' })).toEqual({
      page: 2,
      limit: 20,
      applianceId,
      sort: 'updated',
    });
  });

  it('rejects a malformed applianceId and an unknown sort', () => {
    expect(listSessionsQuerySchema.safeParse({ applianceId: 'nope' }).success).toBe(false);
    expect(listSessionsQuerySchema.safeParse({ sort: 'oldest' }).success).toBe(false);
  });

  it('still rejects a limit above 100', () => {
    expect(listSessionsQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
  });
});

describe('listSessions', () => {
  it('default path is unchanged: user-only where, createdAt order, no appliance lookup', async () => {
    await listSessions(userId, parse());

    expect(prisma.appliance.findFirst).not.toHaveBeenCalled();
    const args = prisma.diagnosisSession.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ userId });
    expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
    expect(args.skip).toBe(0);
    expect(args.take).toBe(20);
    expect(prisma.diagnosisSession.count).toHaveBeenCalledWith({ where: { userId } });
  });

  it('filters by applianceId, always ANDed with the token user', async () => {
    await listSessions(userId, parse({ applianceId }));

    expect(prisma.appliance.findFirst).toHaveBeenCalledWith({
      where: { id: applianceId, userId },
      select: { id: true },
    });
    expect(prisma.diagnosisSession.findMany.mock.calls[0][0].where).toEqual({ userId, applianceId });
    expect(prisma.diagnosisSession.count).toHaveBeenCalledWith({ where: { userId, applianceId } });
  });

  it('orders by last activity with an id tiebreak for sort=updated', async () => {
    await listSessions(userId, parse({ applianceId, sort: 'updated' }));

    expect(prisma.diagnosisSession.findMany.mock.calls[0][0].orderBy).toEqual([
      { updatedAt: 'desc' },
      { id: 'desc' },
    ]);
  });

  it('returns the same 404 for a missing and a foreign appliance, before listing sessions', async () => {
    prisma.appliance.findFirst.mockResolvedValue(null);

    const result = listSessions(userId, parse({ applianceId }));

    await expect(result).rejects.toBeInstanceOf(HttpError);
    await expect(result).rejects.toMatchObject({
      statusCode: 404,
      code: 'APPLIANCE_NOT_FOUND',
      message: 'Appliance not found',
    });
    expect(prisma.diagnosisSession.findMany).not.toHaveBeenCalled();
    expect(prisma.diagnosisSession.count).not.toHaveBeenCalled();
  });

  it('paginates with skip/take and reports the total envelope', async () => {
    prisma.diagnosisSession.count.mockResolvedValue(45);

    const result = await listSessions(userId, parse({ applianceId, page: '3', limit: '20' }));

    const args = prisma.diagnosisSession.findMany.mock.calls[0][0];
    expect(args.skip).toBe(40);
    expect(args.take).toBe(20);
    expect(result).toMatchObject({ page: 3, limit: 20, total: 45, totalPages: 3 });
    expect(result.items).toHaveLength(1);
  });

  it('returns only the session summary fields (no messages, no user id)', async () => {
    const result = await listSessions(userId, parse({ applianceId }));

    expect(Object.keys(result.items[0]).sort()).toEqual(
      ['applianceId', 'createdAt', 'errorCode', 'id', 'status', 'symptom', 'updatedAt', 'verdict'].sort(),
    );
  });
});

// "Most recent activity" relies on Prisma stamping updatedAt on the turn claims
// (updateMany). That is a client-side @updatedAt behaviour, so the DB-free pin
// is structural: the column carries @updatedAt, and no claim sets or freezes
// the value itself. The runtime effect is only provable with `npm run test:db`.
describe('DiagnosisSession.updatedAt tracks activity', () => {
  it('is declared @updatedAt on the model', () => {
    const schema = readFileSync(resolve(process.cwd(), 'prisma/schema.prisma'), 'utf8');
    const model = /model DiagnosisSession \{[\s\S]*?\n\}/.exec(schema)?.[0] ?? '';
    expect(model).toMatch(/updatedAt\s+DateTime\s+@updatedAt/);
  });

  it('is never written explicitly by the session updateMany claims', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/services/diagnosis.service.ts'), 'utf8');
    const claims = [...source.matchAll(/diagnosisSession\.updateMany\(\{[\s\S]*?\n\s{4,6}\}\);/g)].map((m) => m[0]);
    expect(claims.length).toBeGreaterThanOrEqual(3);
    for (const claim of claims) {
      const data = /data:\s*\{[\s\S]*$/.exec(claim)?.[0] ?? '';
      expect(data).not.toMatch(/updatedAt/);
    }
  });
});
