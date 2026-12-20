import request from 'supertest';
import jwt from 'jsonwebtoken';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { Prisma } from '../../src/generated/prisma/client.js';
import { resetRateLimits } from '../../src/middleware/rateLimit.js';
import { signAdminToken } from '../../src/services/adminToken.service.js';
import { hashPassword } from '../../src/services/password.service.js';
import { signAccessToken } from '../../src/services/token.service.js';

// Prisma is replaced entirely, so no request here can reach PostgreSQL.
const db = vi.hoisted(() => ({
  admin: { findUnique: vi.fn(), updateMany: vi.fn() },
  aiResponseReport: { count: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock('../../src/config/prisma.js', () => ({ prisma: db }));

const adminId = '00000000-0000-7000-8000-0000000000a1';
const reportId = '00000000-0000-7000-8000-0000000000b1';
const missingId = '00000000-0000-7000-8000-0000000000b9';
const sessionId = '00000000-0000-7000-8000-0000000000c1';
const password = 'correct-horse-battery';

let adminRow: { id: string; email: string; passwordHash: string; tokenVersion: number };
const bearer = (token: string) => `Bearer ${token}`;
const adminAuth = () => bearer(signAdminToken(adminId, 0));

const listItem = {
  id: reportId,
  createdAt: new Date('2026-12-20T10:00:00.000Z'),
  updatedAt: new Date('2026-12-20T10:00:00.000Z'),
  status: 'PENDING',
  reason: 'UNSAFE_ADVICE',
  sessionId,
  messageId: '00000000-0000-7000-8000-0000000000d1',
  user: { id: 'u1', email: 'a@b.com', username: 'ab' },
};

beforeAll(async () => {
  adminRow = {
    id: adminId,
    email: 'admin@example.com',
    passwordHash: await hashPassword(password),
    tokenVersion: 0,
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimits();
  db.admin.findUnique.mockImplementation(async ({ where }: { where: { id?: string; email?: string } }) =>
    where.id === adminId || where.email === adminRow.email ? adminRow : null,
  );
  db.$transaction.mockImplementation(async (ops: Promise<unknown>[]) => Promise.all(ops));
});

describe('POST /admin/auth/login', () => {
  it('returns an admin token for valid credentials (email is normalised)', async () => {
    const res = await request(app).post('/admin/auth/login').send({ email: ' ADMIN@Example.com ', password });
    expect(res.status).toBe(200);
    expect(res.body.data.admin).toEqual({ id: adminId, email: 'admin@example.com' });
    expect(res.body.data.expiresInSeconds).toBe(env.ADMIN_ACCESS_TOKEN_TTL_SECONDS);
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    const payload = jwt.verify(res.body.data.accessToken, env.ADMIN_JWT_SECRET!, { audience: 'fixit-admin' });
    expect(payload).toMatchObject({ sub: adminId, tv: 0 });
  });

  it('rejects a wrong password and an unknown email with the same 401', async () => {
    const wrong = await request(app).post('/admin/auth/login').send({ email: adminRow.email, password: 'nope-nope-nope' });
    const unknown = await request(app).post('/admin/auth/login').send({ email: 'x@example.com', password });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects missing credentials and extra fields', async () => {
    expect((await request(app).post('/admin/auth/login').send({})).status).toBe(400);
    expect((await request(app).post('/admin/auth/login').send({ email: adminRow.email })).status).toBe(400);
    expect((await request(app).post('/admin/auth/login').send({ email: adminRow.email, password, role: 'x' })).status).toBe(400);
  });

  it('is rate limited', async () => {
    let last = 0;
    for (let i = 0; i < 11; i += 1) {
      last = (await request(app).post('/admin/auth/login').send({})).status;
    }
    expect(last).toBe(429);
  });

  it('has no registration route', async () => {
    const res = await request(app).post('/admin/auth/register').send({ email: 'a@b.com', password });
    expect(res.status).toBe(401);
  });
});

describe('admin authentication middleware', () => {
  const protectedRoutes: ['get' | 'post' | 'patch', string][] = [
    ['post', '/admin/auth/logout'],
    ['get', '/admin/auth/me'],
    ['get', '/admin/reports'],
    ['get', `/admin/reports/${reportId}`],
    ['patch', `/admin/reports/${reportId}/status`],
  ];

  it.each(protectedRoutes)('%s %s rejects a missing token', async (method, path) => {
    expect((await request(app)[method](path)).status).toBe(401);
  });

  it.each(protectedRoutes)('%s %s rejects a mobile-user token', async (method, path) => {
    const res = await request(app)[method](path).set('Authorization', bearer(signAccessToken(adminId)));
    expect(res.status).toBe(401);
  });

  it('rejects a non-Bearer header, garbage, wrong secret and expired tokens', async () => {
    const get = (h: string) => request(app).get('/admin/auth/me').set('Authorization', h);
    expect((await get('Basic abc')).status).toBe(401);
    expect((await get('Bearer garbage')).status).toBe(401);
    const forged = jwt.sign({ type: 'admin-access', tv: 0 }, 'x'.repeat(40), {
      subject: adminId, issuer: 'fixit-api', audience: 'fixit-admin',
    });
    expect((await get(bearer(forged))).status).toBe(401);
    const expired = jwt.sign({ type: 'admin-access', tv: 0 }, env.ADMIN_JWT_SECRET!, {
      subject: adminId, issuer: 'fixit-api', audience: 'fixit-admin', expiresIn: -10,
    });
    expect((await get(bearer(expired))).status).toBe(401);
  });

  it('rejects an admin token signed with the user secret or user audience', async () => {
    const userSecret = jwt.sign({ type: 'admin-access', tv: 0 }, env.JWT_ACCESS_SECRET, {
      subject: adminId, issuer: 'fixit-api', audience: 'fixit-admin',
    });
    const userAudience = jwt.sign({ type: 'admin-access', tv: 0 }, env.ADMIN_JWT_SECRET!, {
      subject: adminId, issuer: 'fixit-api', audience: 'fixit-app',
    });
    for (const token of [userSecret, userAudience]) {
      const res = await request(app).get('/admin/auth/me').set('Authorization', bearer(token));
      expect(res.status).toBe(401);
    }
  });

  it('rejects a revoked token (tokenVersion changed) and a deleted admin', async () => {
    const token = signAdminToken(adminId, 0);
    db.admin.findUnique.mockResolvedValueOnce({ ...adminRow, tokenVersion: 1 });
    expect((await request(app).get('/admin/auth/me').set('Authorization', bearer(token))).status).toBe(401);
    db.admin.findUnique.mockResolvedValueOnce(null);
    expect((await request(app).get('/admin/auth/me').set('Authorization', bearer(token))).status).toBe(401);
  });
});

describe('GET /admin/auth/me and POST /admin/auth/logout', () => {
  it('returns the current admin without secrets', async () => {
    const res = await request(app).get('/admin/auth/me').set('Authorization', adminAuth());
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ admin: { id: adminId, email: adminRow.email } });
  });

  it('logout increments tokenVersion for that admin only', async () => {
    const res = await request(app).post('/admin/auth/logout').set('Authorization', adminAuth());
    expect(res.status).toBe(200);
    expect(db.admin.updateMany).toHaveBeenCalledWith({
      where: { id: adminId },
      data: { tokenVersion: { increment: 1 } },
    });
  });
});

describe('GET /admin/reports', () => {
  beforeEach(() => {
    db.aiResponseReport.count.mockResolvedValue(45);
    db.aiResponseReport.findMany.mockResolvedValue([listItem]);
  });

  it('paginates with defaults, newest first, selecting only list fields', async () => {
    const res = await request(app).get('/admin/reports').set('Authorization', adminAuth());
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ page: 1, limit: 20, total: 45, totalPages: 3 });
    expect(res.body.data.items[0]).toMatchObject({ id: reportId, sessionId, messageId: listItem.messageId });
    const args = db.aiResponseReport.findMany.mock.calls[0]![0];
    expect(args.skip).toBe(0);
    expect(args.take).toBe(20);
    expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
    expect(args.select.message).toBeUndefined();
    expect(args.select.comment).toBeUndefined();
  });

  it('applies page, limit, sort, status and reason', async () => {
    await request(app)
      .get('/admin/reports?page=3&limit=10&sort=oldest&status=IN_REVIEW&reason=OTHER')
      .set('Authorization', adminAuth());
    const args = db.aiResponseReport.findMany.mock.calls[0]![0];
    expect(args).toMatchObject({ skip: 20, take: 10, where: { status: 'IN_REVIEW', reason: 'OTHER' } });
    expect(args.orderBy).toEqual([{ createdAt: 'asc' }, { id: 'asc' }]);
  });

  it('searches IDs when q is a UUID', async () => {
    await request(app).get(`/admin/reports?q=${sessionId.toUpperCase()}`).set('Authorization', adminAuth());
    expect(db.aiResponseReport.findMany.mock.calls[0]![0].where.OR).toEqual([
      { id: sessionId }, { sessionId }, { messageId: sessionId },
    ]);
  });

  it('searches reporter email and username otherwise', async () => {
    await request(app).get('/admin/reports?q=jane').set('Authorization', adminAuth());
    expect(db.aiResponseReport.findMany.mock.calls[0]![0].where.OR).toEqual([
      { user: { email: { contains: 'jane', mode: 'insensitive' } } },
      { user: { username: { contains: 'jane', mode: 'insensitive' } } },
    ]);
  });

  it.each(['status=BOGUS', 'reason=BOGUS', 'sort=sideways', 'page=0', 'limit=101'])(
    'rejects invalid query %s',
    async (qs) => {
      const res = await request(app).get(`/admin/reports?${qs}`).set('Authorization', adminAuth());
      expect(res.status).toBe(400);
      expect(db.aiResponseReport.findMany).not.toHaveBeenCalled();
    },
  );
});

describe('GET /admin/reports/:id', () => {
  const detail = {
    id: reportId,
    createdAt: listItem.createdAt,
    updatedAt: listItem.updatedAt,
    status: 'PENDING',
    reason: 'OTHER',
    comment: 'It said to open the live panel',
    user: listItem.user,
    message: { id: listItem.messageId, content: 'Remove the cover.', createdAt: listItem.createdAt },
    userMessage: { id: 'm0', content: 'Fridge is warm', createdAt: listItem.createdAt },
    session: {
      id: sessionId, status: 'OPEN', verdict: null, symptom: 'warm', errorCode: 'E1',
      createdAt: listItem.createdAt, appliance: { id: 'a1', brand: 'LG', modelNumber: 'X1' },
    },
  };

  it('returns the exact AI response, user message and context', async () => {
    db.aiResponseReport.findUnique.mockResolvedValue(detail);
    const res = await request(app).get(`/admin/reports/${reportId}`).set('Authorization', adminAuth());
    expect(res.status).toBe(200);
    expect(res.body.data.aiMessage.content).toBe('Remove the cover.');
    expect(res.body.data.userMessage.content).toBe('Fridge is warm');
    expect(res.body.data.session.appliance.brand).toBe('LG');
    expect(res.body.data.comment).toBe(detail.comment);
    expect(res.body.data.message).toBeUndefined();
  });

  it('allows a null user message', async () => {
    db.aiResponseReport.findUnique.mockResolvedValue({ ...detail, userMessage: null });
    const res = await request(app).get(`/admin/reports/${reportId}`).set('Authorization', adminAuth());
    expect(res.body.data.userMessage).toBeNull();
  });

  it('404s for a missing report and 400s for a bad id', async () => {
    db.aiResponseReport.findUnique.mockResolvedValue(null);
    const missing = await request(app).get(`/admin/reports/${missingId}`).set('Authorization', adminAuth());
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('REPORT_NOT_FOUND');
    expect((await request(app).get('/admin/reports/nope').set('Authorization', adminAuth())).status).toBe(400);
  });
});

describe('PATCH /admin/reports/:id/status', () => {
  const patch = (id: string, body: object) =>
    request(app).patch(`/admin/reports/${id}/status`).set('Authorization', adminAuth()).send(body);

  it.each(['PENDING', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'])('sets %s and updates only status', async (status) => {
    db.aiResponseReport.update.mockResolvedValue({ ...listItem, status });
    const res = await patch(reportId, { status });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe(status);
    expect(db.aiResponseReport.update.mock.calls[0]![0]).toMatchObject({
      where: { id: reportId },
      data: { status },
    });
    expect(Object.keys(db.aiResponseReport.update.mock.calls[0]![0].data)).toEqual(['status']);
  });

  it('rejects invalid status, missing status and extra fields', async () => {
    expect((await patch(reportId, { status: 'DONE' })).status).toBe(400);
    expect((await patch(reportId, {})).status).toBe(400);
    expect((await patch(reportId, { status: 'RESOLVED', comment: 'x' })).status).toBe(400);
    expect((await patch(reportId, { status: 'RESOLVED', reason: 'OTHER' })).status).toBe(400);
    expect(db.aiResponseReport.update).not.toHaveBeenCalled();
  });

  it('404s for a missing report', async () => {
    db.aiResponseReport.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('missing', { code: 'P2025', clientVersion: 'test' }),
    );
    const res = await patch(missingId, { status: 'RESOLVED' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('REPORT_NOT_FOUND');
  });
});
