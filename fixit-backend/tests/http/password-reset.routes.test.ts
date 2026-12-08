import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

vi.mock('../../src/config/prisma.js', async () => ({
  prisma: (await import('../helpers/fake-reset-db.js')).prisma,
}));
vi.mock('../../src/services/password.service.js', () => ({
  hashPassword: vi.fn(async (password: string) => `hashed:${password}`),
  verifyPassword: vi.fn(),
}));

import { app } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { openApiSpec } from '../../src/docs/openapi.js';
import { resetRateLimits } from '../../src/middleware/rateLimit.js';
import { db, prisma, resetFakeDb } from '../helpers/fake-reset-db.js';

const EMAIL = 'person@example.com';
const originalEnv = { ...env };
const fetchMock = vi.fn<typeof fetch>();

const forgot = (email: string) => request(app).post('/auth/forgot-password').send({ email });
const reset = (body: Record<string, unknown>) => request(app).post('/auth/reset-password').send(body);
const validReset = { email: EMAIL, code: '123456', newPassword: 'new-password-1' };

beforeEach(() => {
  resetFakeDb();
  resetRateLimits();
  Object.assign(env, {
    PASSWORD_RESET_HMAC_SECRET: 'test-only-reset-secret-at-least-32-characters',
    PASSWORD_RESET_MIN_RESPONSE_MS: 0,
    MAIL_PROVIDER: 'brevo',
    BREVO_API_KEY: 'test-dummy-brevo-key',
    BREVO_SENDER_EMAIL: 'sender@example.com',
  });
  db.users.push({ id: 'user-1', email: EMAIL, passwordHash: 'old-hash' });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response('{}', { status: 201 }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  Object.assign(env, originalEnv);
  resetRateLimits();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('POST /auth/forgot-password', () => {
  const generic = { success: true, data: { message: 'If an account exists for that email, we sent a code.' } };

  it('answers known, unknown, cooled-down and undeliverable requests identically', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const known = await forgot(EMAIL);
    const cooledDown = await forgot(EMAIL);
    const unknown = await forgot('nobody@example.com');
    db.codes.length = 0;
    fetchMock.mockImplementation(async () => new Response('{}', { status: 500 }));
    const failed = await forgot(EMAIL);

    for (const response of [known, cooledDown, unknown, failed]) {
      expect(response.status).toBe(200);
      expect(response.body).toEqual(generic);
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('normalises the email before lookup', async () => {
    await forgot('  PERSON@Example.com ');

    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: EMAIL }, select: { id: true } });
  });

  it('rejects an invalid email before any lookup', async () => {
    const response = await forgot('not-an-email');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});

describe('POST /auth/reset-password', () => {
  it('returns one generic error for unknown emails and wrong codes', async () => {
    const unknown = await reset({ ...validReset, email: 'nobody@example.com' });
    const noCode = await reset(validReset);

    for (const response of [unknown, noCode]) {
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        error: { code: 'INVALID_RESET_CODE', message: 'The code is invalid or has expired' },
      });
    }
  });

  it('resets the password with the emailed code and returns no tokens', async () => {
    await forgot(EMAIL);
    const { textContent } = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body));
    const code = /\b(\d{6})\b/.exec(textContent)![1];

    const response = await reset({ ...validReset, code });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true, data: { message: 'Password reset. Please sign in.' } });
    expect(db.users[0]!.passwordHash).toBe('hashed:new-password-1');
  });

  it.each([
    { code: '12345' },
    { code: '1234567' },
    { code: '12a456' },
    { code: 123456 },
    { newPassword: 'short' },
    { newPassword: 'x'.repeat(73) },
  ])('validates the body: %o', async (override) => {
    const response = await reset({ ...validReset, ...override });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('logs no email or query details when the database fails', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    prisma.user.findUnique.mockRejectedValue(new Error(`query for ${EMAIL} failed`));

    const response = await reset(validReset);

    expect(response.status).toBe(500);
    const output = errorLog.mock.calls.flat().join(' ');
    expect(output).toContain('Password reset failed: Error');
    expect(output).not.toContain(EMAIL);
    expect(output).not.toContain(validReset.code);
  });
});

describe('password reset rate limits', () => {
  const START = new Date('2026-01-01T00:00:00Z').getTime();
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  // Only Date is faked, so HTTP and promise timers keep working.
  const at = (offset: number) => vi.setSystemTime(START + offset);
  const resetFor = (email: string) => reset({ ...validReset, email });
  const login = () => request(app).post('/auth/login').send({});

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at(0);
  });
  afterEach(() => vi.useRealTimers());

  it('allows 5 forgot-password requests per IP per 60 seconds', async () => {
    for (let index = 0; index < 5; index += 1) {
      expect((await forgot(`user${index}@example.com`)).status).toBe(200);
    }
    const blocked = await forgot('sixth@example.com');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');

    at(MINUTE - 1);
    expect((await forgot('sixth@example.com')).status).toBe(429);
    at(MINUTE);
    expect((await forgot('sixth@example.com')).status).toBe(200);
  });

  it.each([EMAIL, 'nobody@example.com'])(
    'allows 3 forgot-password requests per normalised email per hour: %s',
    async (email) => {
      // Spaced past the 60 s window, so only the email limit can apply.
      for (const [index, variant] of [email, email.toUpperCase(), `  ${email} `].entries()) {
        at(index * 61_000);
        expect((await forgot(variant)).status).toBe(200);
      }

      for (const offset of [3 * 61_000, HOUR - 1]) {
        at(offset);
        expect((await forgot(email)).status).toBe(429);
      }
      expect((await forgot('someone-else@example.com')).status).toBe(200);

      at(HOUR);
      expect((await forgot(email)).status).toBe(200);
    },
  );

  it('gives registered and unknown emails the same replies up to and past the limit', async () => {
    const replies = async (email: string) => {
      resetRateLimits();
      const seen = [];
      for (let index = 0; index < 4; index += 1) {
        const response = await forgot(email);
        seen.push([response.status, response.body, response.headers['retry-after']]);
      }
      return seen;
    };

    const known = await replies(EMAIL);

    expect(known.map(([status]) => status)).toEqual([200, 200, 200, 429]);
    expect(known[3]![2]).toBe('3600');
    expect(await replies('nobody@example.com')).toEqual(known);
    // The 2nd and 3rd requests fell inside the database cooldown.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('allows 10 reset-password attempts per normalised email per hour', async () => {
    for (let index = 0; index < 10; index += 1) {
      at(index * 61_000);
      expect((await resetFor(index % 2 ? EMAIL.toUpperCase() : EMAIL)).status).toBe(400);
    }

    for (const offset of [10 * 61_000, HOUR - 1]) {
      at(offset);
      expect((await resetFor(EMAIL)).status).toBe(429);
    }
    expect((await resetFor('someone-else@example.com')).status).toBe(400);

    at(HOUR);
    expect((await resetFor(EMAIL)).status).toBe(400);
  });

  it('does not apply the forgot-password IP limit to reset-password', async () => {
    for (let index = 0; index < 6; index += 1) await forgot(`user${index}@example.com`);

    for (let index = 0; index < 11; index += 1) {
      expect((await resetFor(`other${index}@example.com`)).status).toBe(400);
    }
    // The tighter limit does not lock ordinary sign-in routes.
    expect((await login()).status).toBe(400);
  });

  it('keeps the shared auth limit of 30 per IP on top', async () => {
    for (let index = 0; index < 30; index += 1) {
      expect((await resetFor(`user${index}@example.com`)).status).toBe(400);
    }

    expect((await resetFor('next@example.com')).status).toBe(429);
    expect((await forgot('next@example.com')).status).toBe(429);
    expect((await login()).status).toBe(429);

    at(MINUTE);
    expect((await forgot('next@example.com')).status).toBe(200);
  });
});

describe('password reset without a secret', () => {
  it.each(['/auth/forgot-password', '/auth/reset-password'])('returns 503 from %s', async (path) => {
    env.PASSWORD_RESET_HMAC_SECRET = undefined;

    const response = await request(app).post(path).send(validReset);

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('PASSWORD_RESET_UNAVAILABLE');
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('password reset OpenAPI', () => {
  it.each(['/auth/forgot-password', '/auth/reset-password'] as const)('documents %s as public', (path) => {
    const operation = openApiSpec.paths[path].post;

    expect(Object.keys(operation.responses).sort()).toEqual(['200', '400', '429', '500', '503']);
    expect(operation).not.toHaveProperty('security');
  });
});
