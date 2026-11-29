import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../src/utils/httpError.js';

// Route contract for POST /diagnosis/:id/initial-reply. The diagnosis service
// is mocked so no request reaches the database or the AI provider.

const { generateInitialReplyMock } = vi.hoisted(() => ({ generateInitialReplyMock: vi.fn() }));

vi.mock('../../src/services/diagnosis.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/diagnosis.service.js')>();
  return { ...actual, generateInitialReply: generateInitialReplyMock };
});

import { app } from '../../src/app.js';
import { signAccessToken } from '../../src/services/token.service.js';

const userId = '00000000-0000-7000-8000-000000000000';
const sessionId = '00000000-0000-7000-8000-000000000002';

const turn = {
  userMessage: {
    id: '00000000-0000-7000-8000-0000000000b1',
    sessionId,
    role: 'USER',
    content: 'Samsung, model RT21M6215SG/AA\nThe fridge side is warm.',
    createdAt: '2026-11-29T00:00:00.000Z',
  },
  assistantMessage: {
    id: '00000000-0000-7000-8000-0000000000b2',
    sessionId,
    role: 'ASSISTANT',
    content: 'Let us check the airflow first.',
    createdAt: '2026-11-29T00:00:01.000Z',
  },
  progress: { status: 'OPEN', verdict: null, outcome: 'NEEDS_CLARIFICATION' },
  citations: [],
};

beforeEach(() => {
  generateInitialReplyMock.mockReset();
});

describe('POST /diagnosis/:id/initial-reply', () => {
  it('requires authentication before anything else', async () => {
    const response = await request(app).post(`/diagnosis/${sessionId}/initial-reply`);

    expect(response.status).toBe(401);
    expect(generateInitialReplyMock).not.toHaveBeenCalled();
  });

  it('validates the session id', async () => {
    const response = await request(app)
      .post('/diagnosis/not-a-uuid/initial-reply')
      .set('Authorization', `Bearer ${signAccessToken(userId)}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(generateInitialReplyMock).not.toHaveBeenCalled();
  });

  it('returns the turn in the success envelope with the user id from the token, ignoring any body', async () => {
    generateInitialReplyMock.mockResolvedValue(turn);

    const response = await request(app)
      .post(`/diagnosis/${sessionId}/initial-reply`)
      .set('Authorization', `Bearer ${signAccessToken(userId)}`)
      .send({ userId: 'someone-else', content: 'ignored' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true, data: turn });
    expect(generateInitialReplyMock).toHaveBeenCalledWith(userId, { id: sessionId });
  });

  it('maps service errors to the API error envelope', async () => {
    generateInitialReplyMock.mockRejectedValue(
      new HttpError(409, 'INITIAL_REPLY_NOT_AVAILABLE', 'This conversation has already started'),
    );

    const response = await request(app)
      .post(`/diagnosis/${sessionId}/initial-reply`)
      .set('Authorization', `Bearer ${signAccessToken(userId)}`);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      success: false,
      error: { code: 'INITIAL_REPLY_NOT_AVAILABLE', message: 'This conversation has already started' },
    });
  });
});
