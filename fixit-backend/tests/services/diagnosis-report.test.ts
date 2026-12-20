import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageRole, Prisma } from '../../src/generated/prisma/client.js';

// POST /diagnosis/:id/messages/:messageId/report. Prisma is mocked; no
// database, network or provider call is made.

const { prisma } = vi.hoisted(() => ({
  prisma: {
    diagnosisSession: { findFirst: vi.fn() },
    message: { findFirst: vi.fn() },
    aiResponseReport: { create: vi.fn() },
  },
}));

vi.mock('../../src/config/prisma.js', () => ({ prisma }));

import { app } from '../../src/app.js';
import { signAccessToken } from '../../src/services/token.service.js';

const userId = '00000000-0000-7000-8000-000000000000';
const sessionId = '00000000-0000-7000-8000-000000000001';
const assistantId = '00000000-0000-7000-8000-0000000000a2';
const userMsgId = '00000000-0000-7000-8000-0000000000a1';
const requestId = '00000000-0000-7000-8000-0000000000c1';
const path = `/diagnosis/${sessionId}/messages/${assistantId}/report`;
const auth = `Bearer ${signAccessToken(userId)}`;

function post(body: unknown) {
  return request(app).post(path).set('Authorization', auth).send(body as object);
}

function uniqueViolation(meta?: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
    ...(meta ? { meta } : {}),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  prisma.diagnosisSession.findFirst.mockResolvedValue({ id: sessionId, status: 'OPEN' });
  // 1st call: the reported assistant message; 2nd call: its user message.
  prisma.message.findFirst
    .mockResolvedValueOnce({ id: assistantId, clientRequestId: requestId })
    .mockResolvedValueOnce({ id: userMsgId });
  prisma.aiResponseReport.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
    id: '00000000-0000-7000-8000-0000000000f1',
    messageId: data.messageId,
    reason: data.reason,
    status: 'PENDING',
    createdAt: new Date('2026-12-20T00:00:00.000Z'),
  }));
});

describe('POST /diagnosis/:id/messages/:messageId/report', () => {
  it('stores a valid report for the authenticated owner and links the user message', async () => {
    const response = await post({ reason: 'OTHER', comment: '  Wrong part named  ' });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      success: true,
      data: { messageId: assistantId, reason: 'OTHER', status: 'PENDING' },
    });
    expect(prisma.diagnosisSession.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: sessionId, userId } }),
    );
    expect(prisma.message.findFirst).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ where: { id: assistantId, sessionId, role: MessageRole.ASSISTANT } }),
    );
    expect(prisma.aiResponseReport.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          userId,
          sessionId,
          messageId: assistantId,
          userMessageId: userMsgId,
          reason: 'OTHER',
          comment: 'Wrong part named',
        },
      }),
    );
  });

  it('accepts a non-OTHER reason without a comment', async () => {
    const response = await post({ reason: 'UNSAFE_ADVICE' });

    expect(response.status).toBe(201);
    expect(prisma.aiResponseReport.create.mock.calls[0]?.[0].data.comment).toBeNull();
  });

  it('rejects an invalid reason', async () => {
    const response = await post({ reason: 'RUDE' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(prisma.aiResponseReport.create).not.toHaveBeenCalled();
  });

  it('rejects a comment on a non-OTHER reason', async () => {
    const response = await post({ reason: 'NOT_HELPFUL', comment: 'meh' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(prisma.aiResponseReport.create).not.toHaveBeenCalled();
  });

  it('rejects a comment over 500 characters and accepts exactly 500', async () => {
    const tooLong = await post({ reason: 'OTHER', comment: 'x'.repeat(501) });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.error.code).toBe('VALIDATION_ERROR');

    const exact = await post({ reason: 'OTHER', comment: 'x'.repeat(500) });
    expect(exact.status).toBe(201);
  });

  it('rejects an unauthenticated request before validation or database access', async () => {
    const response = await request(app).post(path).send({});

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(prisma.diagnosisSession.findFirst).not.toHaveBeenCalled();
  });

  it('returns 404 when the session is not owned by the caller', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(null);

    const response = await post({ reason: 'NOT_HELPFUL' });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('SESSION_NOT_FOUND');
    expect(prisma.message.findFirst).not.toHaveBeenCalled();
    expect(prisma.aiResponseReport.create).not.toHaveBeenCalled();
  });

  it('returns 404 when the message is a USER message (or not in the session)', async () => {
    // The lookup filters on role ASSISTANT, so a USER message finds nothing.
    prisma.message.findFirst.mockReset();
    prisma.message.findFirst.mockResolvedValue(null);

    const response = await post({ reason: 'NOT_HELPFUL' });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('MESSAGE_NOT_FOUND');
    expect(prisma.aiResponseReport.create).not.toHaveBeenCalled();
  });

  it('returns 409 REPORT_ALREADY_EXISTS for a duplicate report', async () => {
    prisma.aiResponseReport.create.mockRejectedValue(uniqueViolation({ target: ['messageId'] }));

    const response = await post({ reason: 'WRONG_FOR_APPLIANCE' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      success: false,
      error: { code: 'REPORT_ALREADY_EXISTS', message: 'You have already reported this reply' },
    });
  });

  it.each([
    ['a string target', { target: 'AiResponseReport_messageId_key' }],
    ['a driver adapter constraint field', { driverAdapterError: { cause: { constraint: { fields: ['messageId'] } } } }],
    ['a driver adapter constraint index', { driverAdapterError: { cause: { constraint: { index: 'AiResponseReport_messageId_key' } } } }],
  ])('maps the messageId unique violation reported as %s to 409', async (_name, meta) => {
    prisma.aiResponseReport.create.mockRejectedValue(uniqueViolation(meta));

    const response = await post({ reason: 'NOT_HELPFUL' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('REPORT_ALREADY_EXISTS');
  });

  it.each([
    ['another constraint', { target: ['id'] }],
    ['no target', undefined],
  ])('does not turn a unique violation with %s into REPORT_ALREADY_EXISTS', async (_name, meta) => {
    prisma.aiResponseReport.create.mockRejectedValue(uniqueViolation(meta));

    const response = await post({ reason: 'NOT_HELPFUL' });

    expect(response.status).toBe(500);
    expect(response.body.error.code).not.toBe('REPORT_ALREADY_EXISTS');
  });

  it('returns 404 for an ASSISTANT message that belongs to a different session', async () => {
    // The caller owns the URL session, but the message row lives in another
    // one, so the (id, sessionId, role) lookup finds nothing.
    const otherSessionMessageId = '00000000-0000-7000-8000-0000000000b2';
    prisma.message.findFirst.mockReset();
    prisma.message.findFirst.mockImplementation(
      async ({ where }: { where: { id: string; sessionId: string } }) =>
        where.id === otherSessionMessageId && where.sessionId === sessionId
          ? null
          : { id: where.id, clientRequestId: null },
    );

    const response = await request(app)
      .post(`/diagnosis/${sessionId}/messages/${otherSessionMessageId}/report`)
      .set('Authorization', auth)
      .send({ reason: 'NOT_HELPFUL' });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('MESSAGE_NOT_FOUND');
    expect(prisma.message.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: otherSessionMessageId, sessionId, role: MessageRole.ASSISTANT } }),
    );
    expect(prisma.aiResponseReport.create).not.toHaveBeenCalled();
  });

  it('stores a null userMessageId for an older reply with no identifiable user message', async () => {
    prisma.message.findFirst.mockReset();
    prisma.message.findFirst.mockResolvedValueOnce({ id: assistantId, clientRequestId: null });

    const response = await post({ reason: 'NOT_HELPFUL' });

    expect(response.status).toBe(201);
    expect(prisma.message.findFirst).toHaveBeenCalledTimes(1);
    expect(prisma.aiResponseReport.create.mock.calls[0]?.[0].data.userMessageId).toBeNull();
  });

  it('stores a null userMessageId when the reply key matches no user message', async () => {
    prisma.message.findFirst.mockReset();
    prisma.message.findFirst
      .mockResolvedValueOnce({ id: assistantId, clientRequestId: requestId })
      .mockResolvedValueOnce(null);

    const response = await post({ reason: 'NOT_HELPFUL' });

    expect(response.status).toBe(201);
    expect(prisma.aiResponseReport.create.mock.calls[0]?.[0].data.userMessageId).toBeNull();
  });
});
