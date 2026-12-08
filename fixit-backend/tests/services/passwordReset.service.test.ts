import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/prisma.js', async () => ({
  prisma: (await import('../helpers/fake-reset-db.js')).prisma,
}));
// bcrypt cost 12 would dominate the run; hashing itself is unchanged code.
vi.mock('../../src/services/password.service.js', () => ({
  hashPassword: vi.fn(async (password: string) => `hashed:${password}`),
  verifyPassword: vi.fn(),
}));

import { env } from '../../src/config/env.js';
import {
  hashResetCode,
  requestPasswordReset,
  resetPassword,
} from '../../src/services/passwordReset.service.js';
import { hashPassword } from '../../src/services/password.service.js';
import { db, prisma, resetFakeDb } from '../helpers/fake-reset-db.js';

const SECRET = 'test-only-reset-secret-at-least-32-characters';
const API_KEY = 'test-dummy-brevo-key';
const EMAIL = 'person@example.com';
const originalEnv = { ...env };

const fetchMock = vi.fn<typeof fetch>();
let logged: string[] = [];

function sentCode(call = fetchMock.mock.calls.length - 1): string {
  const body = JSON.parse(String(fetchMock.mock.calls[call]![1]!.body)) as { textContent: string };
  return /\b(\d{6})\b/.exec(body.textContent)![1]!;
}

const wrongCode = (code: string) => (code === '000000' ? '000001' : '000000');

const reset = (code: string, email = EMAIL) =>
  resetPassword({ email, code, newPassword: 'new-password-1' });

const invalidCode = { statusCode: 400, code: 'INVALID_RESET_CODE' };

// Moves every stored code into the past so the cooldown no longer applies.
function age(milliseconds: number): void {
  for (const row of db.codes) row.createdAt = new Date((row.createdAt as Date).getTime() - milliseconds);
}

beforeEach(() => {
  resetFakeDb();
  Object.assign(env, originalEnv, {
    PASSWORD_RESET_HMAC_SECRET: SECRET,
    PASSWORD_RESET_MIN_RESPONSE_MS: 0,
    MAIL_PROVIDER: 'brevo',
    BREVO_API_KEY: API_KEY,
    BREVO_SENDER_EMAIL: 'sender@example.com',
  });
  db.users.push({ id: 'user-1', email: EMAIL, passwordHash: 'old-hash' });
  db.tokens.push(
    { id: 't1', userId: 'user-1', revokedAt: null },
    { id: 't2', userId: 'user-1', revokedAt: null },
    { id: 't3', userId: 'user-2', revokedAt: null },
  );

  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response('{}', { status: 201 }));
  vi.stubGlobal('fetch', fetchMock);

  logged = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    });
  }
});

afterEach(() => {
  Object.assign(env, originalEnv);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('requestPasswordReset', () => {
  it('stores only a user-bound HMAC with a 15-minute expiry and emails the code', async () => {
    await requestPasswordReset({ email: EMAIL });

    const code = sentCode();
    const [row] = db.codes;
    expect(row!.codeHash).toBe(createHmac('sha256', SECRET).update(`user-1:${code}`).digest('hex'));
    expect(JSON.stringify(row)).not.toContain(`"${code}"`);
    expect((row!.expiresAt as Date).getTime() - (row!.createdAt as Date).getTime()).toBe(15 * 60 * 1000);
    expect(hashResetCode(SECRET, 'user-2', code)).not.toBe(row!.codeHash);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('locks the account row before checking the limits', async () => {
    await requestPasswordReset({ email: EMAIL });

    const [strings, userId] = prisma.$queryRaw.mock.calls[0] as [TemplateStringsArray, string];
    expect(strings.join('?')).toContain('FOR NO KEY UPDATE');
    expect(userId).toBe('user-1');
    expect(prisma.$queryRaw.mock.invocationCallOrder[0]!).toBeLessThan(
      prisma.passwordResetCode.count.mock.invocationCallOrder[0]!,
    );
  });

  it('does nothing for an unknown email', async () => {
    await expect(requestPasswordReset({ email: 'nobody@example.com' })).resolves.toBeUndefined();

    expect(db.codes).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends nothing during the resend cooldown', async () => {
    await requestPasswordReset({ email: EMAIL });
    await expect(requestPasswordReset({ email: EMAIL })).resolves.toBeUndefined();

    expect(db.codes).toHaveLength(1);
    expect(db.codes[0]!.usedAt).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('issues one code for concurrent requests', async () => {
    await Promise.all([requestPasswordReset({ email: EMAIL }), requestPasswordReset({ email: EMAIL })]);

    expect(db.codes).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('enforces the hourly cap, counting superseded codes', async () => {
    for (let index = 0; index < 5; index += 1) {
      await requestPasswordReset({ email: EMAIL });
      age(61_000);
    }
    await expect(requestPasswordReset({ email: EMAIL })).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(5);

    age(60 * 60 * 1000);
    await requestPasswordReset({ email: EMAIL });
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it('ends the cooldown at exactly 60 seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const start = Date.now();
    await requestPasswordReset({ email: EMAIL });

    vi.setSystemTime(start + 59_999);
    await requestPasswordReset({ email: EMAIL });
    expect(db.codes).toHaveLength(1);

    vi.setSystemTime(start + 60_000);
    await requestPasswordReset({ email: EMAIL });
    expect(db.codes).toHaveLength(2);
    vi.useRealTimers();
  });

  it('caps codes at 5 in a rolling hour, not a calendar or fixed one', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const start = Date.now();
    const requestAt = async (offset: number) => {
      vi.setSystemTime(start + offset);
      await requestPasswordReset({ email: EMAIL });
      return db.codes.length;
    };
    const minutes = (count: number) => count * 60_000;

    for (const [index, offset] of [0, 10, 20, 30, 40].entries()) {
      expect(await requestAt(minutes(offset))).toBe(index + 1);
    }
    expect(await requestAt(minutes(60) - 1)).toBe(5);
    // Only the oldest code has left the window, so exactly one more is allowed.
    expect(await requestAt(minutes(60))).toBe(6);
    expect(await requestAt(minutes(62))).toBe(6);
    expect(await requestAt(minutes(70))).toBe(7);
    vi.useRealTimers();
  });

  it('invalidates the superseded code', async () => {
    await requestPasswordReset({ email: EMAIL });
    const first = sentCode();
    age(61_000);
    await requestPasswordReset({ email: EMAIL });
    const second = sentCode();

    expect(db.codes[0]!.usedAt).toBeInstanceOf(Date);
    expect(db.codes[1]!.usedAt).toBeNull();
    if (first !== second) await expect(reset(first)).rejects.toMatchObject(invalidCode);
    await expect(reset(second)).resolves.toBeUndefined();
  });

  it.each([
    ['an HTTP failure', () => Promise.resolve(new Response(`bad ${EMAIL}`, { status: 401 })), 'BREVO_HTTP_401'],
    ['a timeout', () => Promise.reject(new DOMException(`slow ${EMAIL} ${API_KEY}`, 'TimeoutError')), 'TimeoutError'],
    ['a network error', () => Promise.reject(new TypeError(`fetch failed ${API_KEY}`)), 'TypeError'],
  ])('swallows %s without a retry and logs only the reason', async (_label, outcome, reason) => {
    fetchMock.mockImplementation(outcome);

    await expect(requestPasswordReset({ email: EMAIL })).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    // The whole line is asserted, so no other field can slip into it.
    expect(logged.map((line) => JSON.parse(line))).toEqual([
      { timestamp: expect.any(String), level: 'warn', event: 'password_reset_mail_failed', reason },
    ]);
    for (const secret of [sentCode(), API_KEY, EMAIL]) expect(logged[0]).not.toContain(secret);
  });

  it('keeps the same outcome when storing the code fails', async () => {
    prisma.passwordResetCode.create.mockRejectedValue(
      Object.assign(new Error(`insert failed for ${EMAIL}`), { name: 'PrismaClientKnownRequestError', code: 'P2021' }),
    );

    await expect(requestPasswordReset({ email: EMAIL })).resolves.toBeUndefined();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(logged).toEqual(['Password reset email not sent: PrismaClientKnownRequestError P2021']);
  });

  it('does not repeat query details when the account lookup fails', async () => {
    prisma.user.findUnique.mockRejectedValue(new Error(`lookup of ${EMAIL} failed`));

    const error = await requestPasswordReset({ email: EMAIL }).catch((caught: unknown) => caught);

    expect((error as Error).message).toBe('Password reset lookup failed: Error');
  });

  it('pads known and unknown emails to the minimum response time', async () => {
    env.PASSWORD_RESET_MIN_RESPONSE_MS = 120;

    for (const email of [EMAIL, 'nobody@example.com']) {
      const startedAt = Date.now();
      await requestPasswordReset({ email });
      // Small allowance for timer granularity.
      expect(Date.now() - startedAt).toBeGreaterThanOrEqual(110);
    }
  });

  it('is unavailable without the secret', async () => {
    env.PASSWORD_RESET_HMAC_SECRET = undefined;

    await expect(requestPasswordReset({ email: EMAIL })).rejects.toMatchObject({
      statusCode: 503,
      code: 'PASSWORD_RESET_UNAVAILABLE',
    });
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('never logs the code, key or email on success', async () => {
    await requestPasswordReset({ email: EMAIL });
    await reset(sentCode());

    expect(logged).toEqual([]);
  });
});

describe('resetPassword', () => {
  let code: string;

  beforeEach(async () => {
    await requestPasswordReset({ email: EMAIL });
    code = sentCode();
  });

  it('updates the hash and revokes only that user’s refresh tokens, once', async () => {
    await expect(reset(code)).resolves.toBeUndefined();

    expect(hashPassword).toHaveBeenCalledWith('new-password-1');
    expect(db.users[0]!.passwordHash).toBe('hashed:new-password-1');
    expect(db.codes[0]!.usedAt).toBeInstanceOf(Date);
    expect(db.tokens.map((token) => token.revokedAt !== null)).toEqual([true, true, false]);

    await expect(reset(code)).rejects.toMatchObject(invalidCode);
  });

  it('lets only one of two concurrent correct submissions succeed', async () => {
    const results = await Promise.allSettled([reset(code), reset(code)]);

    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(prisma.user.updateMany).toHaveBeenCalledTimes(1);
  });

  it('rolls back the claim and password when revocation fails', async () => {
    prisma.refreshToken.updateMany.mockRejectedValue(new Error('connection lost'));

    await expect(reset(code)).rejects.toThrow('Password reset failed: Error');

    expect(db.users[0]!.passwordHash).toBe('old-hash');
    expect(db.codes[0]!.usedAt).toBeNull();
  });

  it('gives an unknown email the same error as a wrong code', async () => {
    await expect(reset(code, 'nobody@example.com')).rejects.toMatchObject(invalidCode);
    await expect(reset(wrongCode(code))).rejects.toMatchObject(invalidCode);

    expect(db.users[0]!.passwordHash).toBe('old-hash');
    expect(db.tokens.every((token) => token.revokedAt === null)).toBe(true);
  });

  it('rejects an expired code without spending an attempt', async () => {
    db.codes[0]!.expiresAt = new Date(Date.now() - 1);

    await expect(reset(code)).rejects.toMatchObject(invalidCode);
    expect(db.codes[0]!.attempts).toBe(0);
  });

  it('locks the code after five wrong attempts', async () => {
    for (let index = 0; index < 5; index += 1) {
      await expect(reset(wrongCode(code))).rejects.toMatchObject(invalidCode);
    }

    await expect(reset(code)).rejects.toMatchObject(invalidCode);
    expect(db.codes[0]!.attempts).toBe(5);
    expect(hashPassword).not.toHaveBeenCalled();
  });

  it('allows only one of two concurrent last attempts to be compared', async () => {
    db.codes[0]!.attempts = 4;

    const results = await Promise.allSettled([reset(wrongCode(code)), reset(code)]);

    // The wrong guess consumed the last attempt first, so the right code loses.
    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    expect(db.codes[0]!.attempts).toBe(5);
    expect(db.users[0]!.passwordHash).toBe('old-hash');
  });

  it('consumes an attempt before comparing the code', async () => {
    prisma.passwordResetCode.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(reset(code)).rejects.toMatchObject(invalidCode);
    expect(hashPassword).not.toHaveBeenCalled();
  });

  it.each([
    ['success', () => reset(code)],
    ['a wrong code', () => reset(wrongCode(code))],
    ['an unknown email', () => reset(code, 'nobody@example.com')],
  ])('pads %s to the minimum response time', async (_label, attempt) => {
    env.PASSWORD_RESET_MIN_RESPONSE_MS = 120;
    const startedAt = Date.now();

    await attempt().catch((error: unknown) => expect(error).toMatchObject(invalidCode));

    // Small allowance for timer granularity.
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(110);
  });

  it('does not delay or replace an unexpected failure', async () => {
    env.PASSWORD_RESET_MIN_RESPONSE_MS = 10_000;
    prisma.user.findUnique.mockRejectedValue(new Error('connection lost'));
    const startedAt = Date.now();

    await expect(reset(code)).rejects.toThrow('Password reset failed: Error');

    expect(Date.now() - startedAt).toBeLessThan(2_000);
  });

  it('rejects a code hashed for another user', async () => {
    db.codes[0]!.codeHash = hashResetCode(SECRET, 'user-2', code);

    await expect(reset(code)).rejects.toMatchObject(invalidCode);
  });
});
