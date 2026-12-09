import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';
import { resetRateLimits } from '../../src/middleware/rateLimit.js';

// These tests exercise routing and middleware only. None of the chosen requests
// reaches a controller that touches PostgreSQL.
beforeEach(() => resetRateLimits());
afterEach(() => resetRateLimits());

describe('trust proxy setting', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('is 0 (no proxy trusted) by default', () => {
    expect(app.get('trust proxy')).toBe(0);
  });

  it('receives the validated TRUST_PROXY_HOPS value', async () => {
    vi.resetModules();
    vi.stubEnv('TRUST_PROXY_HOPS', '2');
    const { app: configured } = await import('../../src/app.js');

    expect(configured.get('trust proxy')).toBe(2);
  });
});

describe('HTTP app smoke tests', () => {
  it('returns the standard error envelope for an unknown route', async () => {
    const response = await request(app).get('/definitely-not-a-route');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Route not found' },
    });
  });

  it('rejects an invalid login body before the controller runs', async () => {
    const response = await request(app).post('/auth/login').send({});

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      success: false,
      error: { code: 'VALIDATION_ERROR' },
    });
  });

  it('rejects a missing bearer token on a protected route', async () => {
    const response = await request(app).get('/auth/me');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
    });
  });

  it.each([
    ['a syntax error', '{"password": hunter2secret}'],
    ['a long body', `{"email":"person@example.com","code":"123456","newPassword": hunter2secret}`],
    ['a non-object body', '"hunter2secret"'],
  ])('never logs request-body content for malformed JSON: %s', async (_label, body) => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await request(app)
      .post('/auth/reset-password')
      .set('content-type', 'application/json')
      .send(body);

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
    expect(errorLog.mock.calls).toEqual([['Unhandled error: entity.parse.failed']]);
    errorLog.mockRestore();
  });

  it('rate limits repeated unauthenticated auth requests', async () => {
    for (let index = 0; index < 30; index += 1) {
      await request(app).post('/auth/login').send({});
    }

    const response = await request(app).post('/auth/login').send({});

    expect(response.status).toBe(429);
    expect(response.body.error.code).toBe('RATE_LIMITED');
    expect(response.headers['retry-after']).toBeDefined();
  });
});
