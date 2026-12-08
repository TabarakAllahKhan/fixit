// Password reset against real PostgreSQL: the row lock, the conditional updates
// under concurrency, transaction rollback and the cascade. The rules themselves
// are covered DB-free in tests/services/passwordReset.service.test.ts.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The mailer is replaced as a whole send function, so no test can reach Brevo.
const mail = vi.hoisted(() => ({ sent: [] as Array<{ to: string; code: string }> }));
vi.mock('../../src/services/mail.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/services/mail.service.js')>()),
  sendPasswordResetCode: vi.fn(async (message: { to: string; code: string }) => {
    mail.sent.push(message);
  }),
}));

// Real bcrypt, with an optional pause that lets a test hold several resets at
// the point just before their transactions.
const hashing = vi.hoisted(() => ({ pause: undefined as (() => Promise<void>) | undefined }));
vi.mock('../../src/services/password.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/password.service.js')>();
  return {
    ...actual,
    hashPassword: async (password: string) => {
      await hashing.pause?.();
      return actual.hashPassword(password);
    },
  };
});

import { env } from '../../src/config/env.js';
import { prisma } from '../../src/config/prisma.js';
import { hashResetCode, requestPasswordReset, resetPassword } from '../../src/services/passwordReset.service.js';
import { verifyPassword } from '../../src/services/password.service.js';
import { createTestUser, deleteTestUsers, disconnectTestPrisma, type TestUser } from './helpers.js';

const SECRET = 'db-test-only-reset-secret-at-least-32-characters';
const NEW_PASSWORD = 'DbTest-new-password-2';
const invalidCode = { statusCode: 400, code: 'INVALID_RESET_CODE' };
const originalEnv = { ...env };
const createdUserIds: string[] = [];

beforeEach(() => {
  Object.assign(env, originalEnv, {
    PASSWORD_RESET_HMAC_SECRET: SECRET,
    PASSWORD_RESET_MIN_RESPONSE_MS: 0,
    PASSWORD_RESET_CODE_TTL_MINUTES: 15,
    PASSWORD_RESET_MAX_ATTEMPTS: 5,
    PASSWORD_RESET_RESEND_COOLDOWN_SECONDS: 60,
    PASSWORD_RESET_MAX_PER_HOUR: 5,
  });
  mail.sent.length = 0;
  hashing.pause = undefined;
});

afterEach(async () => {
  hashing.pause = undefined;
  vi.restoreAllMocks();
  Object.assign(env, originalEnv);
  // Cascades to the reset codes and refresh tokens.
  await deleteTestUsers(createdUserIds.splice(0));
});

afterAll(async () => {
  await disconnectTestPrisma();
});

async function newUser(): Promise<TestUser> {
  const { user } = await createTestUser();
  createdUserIds.push(user.id);
  return user;
}

function codesFor(userId: string) {
  return prisma.passwordResetCode.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
}

async function issuedCode(user: TestUser): Promise<string> {
  await requestPasswordReset({ email: user.email });
  const message = mail.sent.at(-1);
  if (message?.to !== user.email) throw new Error('Expected a reset code to be issued');
  return message.code;
}

const wrongCode = (code: string) => (code === '000000' ? '000001' : '000000');

const reset = (user: TestUser, code: string, newPassword = NEW_PASSWORD) =>
  resetPassword({ email: user.email, code, newPassword });

async function passwordIs(userId: string, password: string): Promise<boolean> {
  const row = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  return verifyPassword(password, row.passwordHash);
}

function activeTokens(userId: string): Promise<number> {
  return prisma.refreshToken.count({ where: { userId, revokedAt: null } });
}

// Runs the real interactive transaction, with one model method made to throw.
function failInsideTransaction(model: string, method: string, failure: Error): void {
  const realTransaction = prisma.$transaction.bind(prisma) as (
    callback: (tx: object) => Promise<unknown>,
  ) => Promise<unknown>;
  const bound = (target: object, property: string | symbol) => {
    const value = Reflect.get(target, property);
    return typeof value === 'function' ? value.bind(target) : value;
  };

  vi.spyOn(prisma, '$transaction').mockImplementationOnce(((callback: (tx: object) => Promise<unknown>) =>
    realTransaction((tx) =>
      callback(
        new Proxy(tx, {
          get(client, property) {
            if (property !== model) return bound(client, property);
            return new Proxy(Reflect.get(client, property) as object, {
              get(delegate, name) {
                if (name !== method) return bound(delegate, name);
                return async () => {
                  throw failure;
                };
              },
            });
          },
        }),
      ),
    )) as never);
}

describe('password reset code issuing', () => {
  it('stores only a user-bound HMAC with the configured expiry', async () => {
    const user = await newUser();
    const code = await issuedCode(user);

    const rows = await codesFor(user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      codeHash: hashResetCode(SECRET, user.id, code),
      attempts: 0,
      usedAt: null,
    });
    expect(rows[0]!.expiresAt.getTime() - rows[0]!.createdAt.getTime()).toBe(15 * 60 * 1000);
  });

  it('waits for the account row lock, without blocking inserts that reference the user', async () => {
    const user = await newUser();
    let issuing: Promise<void> | undefined;

    await prisma.$transaction(
      async (holder) => {
        await holder.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id}::uuid FOR NO KEY UPDATE`;

        // A login during the lock still works: it only needs a key-share lock.
        await prisma.refreshToken.create({
          data: {
            userId: user.id,
            familyId: user.id,
            tokenHash: `dbtest-lock-${user.id}`,
            expiresAt: new Date(Date.now() + 60_000),
          },
        });

        issuing = requestPasswordReset({ email: user.email });

        // Ask PostgreSQL whether the request is really waiting on a lock,
        // rather than inferring it from elapsed time.
        await vi.waitFor(
          async () => {
            const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
              SELECT count(*)::int AS waiting FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event_type = 'Lock'
                AND query LIKE '%FOR NO KEY UPDATE%'
            `;
            expect(row!.waiting).toBeGreaterThan(0);
          },
          { timeout: 3_000, interval: 100 },
        );
        expect(await codesFor(user.id)).toEqual([]);
      },
      { timeout: 15_000 },
    );

    await issuing;
    expect(await codesFor(user.id)).toHaveLength(1);
    expect(mail.sent).toHaveLength(1);
  });

  it('issues one code and sends one email for concurrent requests', async () => {
    const user = await newUser();
    // A failed transaction is swallowed and only logged, so watch for it.
    const warn = vi.spyOn(console, 'warn');

    await Promise.all(Array.from({ length: 3 }, () => requestPasswordReset({ email: user.email })));

    expect(warn).not.toHaveBeenCalled();
    expect(await codesFor(user.id)).toHaveLength(1);
    expect(mail.sent).toHaveLength(1);
  });

  it('supersedes the earlier code once the cooldown has passed', async () => {
    const user = await newUser();
    const first = await issuedCode(user);

    await requestPasswordReset({ email: user.email });
    expect(mail.sent).toHaveLength(1);

    await prisma.passwordResetCode.updateMany({
      where: { userId: user.id },
      data: { createdAt: new Date(Date.now() - 61_000) },
    });
    const second = await issuedCode(user);

    const rows = await codesFor(user.id);
    expect(rows).toHaveLength(2);
    expect(rows[0]!.usedAt).toBeInstanceOf(Date);
    expect(rows[1]!.usedAt).toBeNull();
    if (first !== second) await expect(reset(user, first)).rejects.toMatchObject(invalidCode);
    await expect(reset(user, second)).resolves.toBeUndefined();
  });

  it('caps codes per rolling hour, counting used ones', async () => {
    const user = await newUser();
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    await prisma.passwordResetCode.createMany({
      data: [50, 40, 30, 20, 10].map((minutes) => ({
        userId: user.id,
        codeHash: 'superseded',
        createdAt: minutesAgo(minutes),
        expiresAt: minutesAgo(minutes - 15),
        usedAt: minutesAgo(minutes),
      })),
    });

    await requestPasswordReset({ email: user.email });
    expect(mail.sent).toHaveLength(0);

    // Move the oldest row out of the window; exactly one more is then allowed.
    const [oldest] = await codesFor(user.id);
    await prisma.passwordResetCode.update({
      where: { id: oldest!.id },
      data: { createdAt: minutesAgo(61) },
    });
    await requestPasswordReset({ email: user.email });
    expect(mail.sent).toHaveLength(1);
    expect(await codesFor(user.id)).toHaveLength(6);
  });

  it('keeps the earlier code active when storing the new one fails', async () => {
    const user = await newUser();
    await issuedCode(user);
    await prisma.passwordResetCode.updateMany({
      where: { userId: user.id },
      data: { createdAt: new Date(Date.now() - 61_000) },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    failInsideTransaction('passwordResetCode', 'create', new Error('simulated insert failure'));

    await expect(requestPasswordReset({ email: user.email })).resolves.toBeUndefined();

    const rows = await codesFor(user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.usedAt).toBeNull();
    expect(mail.sent).toHaveLength(1);
  });
});

describe('password reset', () => {
  it('changes the password, revokes only that user’s refresh tokens and works once', async () => {
    const user = await newUser();
    const other = await newUser();
    const code = await issuedCode(user);

    await expect(reset(user, code)).resolves.toBeUndefined();

    expect(await passwordIs(user.id, NEW_PASSWORD)).toBe(true);
    expect(await activeTokens(user.id)).toBe(0);
    expect(await activeTokens(other.id)).toBe(1);
    expect((await codesFor(user.id))[0]!.usedAt).toBeInstanceOf(Date);
    await expect(reset(user, code)).rejects.toMatchObject(invalidCode);
  });

  it('lets only one of two resets that both passed the code check commit', async () => {
    const user = await newUser();
    const code = await issuedCode(user);
    let arrived = 0;
    let release!: () => void;
    const bothArrived = new Promise<void>((resolve) => {
      release = resolve;
    });
    hashing.pause = () => {
      arrived += 1;
      if (arrived === 2) release();
      return bothArrived;
    };

    const passwords = ['DbTest-winner-password-A', 'DbTest-winner-password-B'];
    const results = await Promise.allSettled(passwords.map((password) => reset(user, code, password)));

    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    const loser = results.find((result) => result.status === 'rejected');
    expect((loser as PromiseRejectedResult).reason).toMatchObject(invalidCode);
    const winner = results.findIndex((result) => result.status === 'fulfilled');
    expect(await passwordIs(user.id, passwords[winner]!)).toBe(true);
  });

  it('never consumes more than the attempt limit under parallel guesses', async () => {
    const user = await newUser();
    const code = await issuedCode(user);

    const results = await Promise.allSettled(
      Array.from({ length: 12 }, () => reset(user, wrongCode(code))),
    );

    // Every guess must be refused as a bad code, not as a database failure.
    for (const result of results) {
      expect(result.status).toBe('rejected');
      expect((result as PromiseRejectedResult).reason).toMatchObject(invalidCode);
    }
    expect((await codesFor(user.id))[0]!.attempts).toBe(5);
    await expect(reset(user, code)).rejects.toMatchObject(invalidCode);
    expect(await passwordIs(user.id, NEW_PASSWORD)).toBe(false);
  });

  it('rejects an expired code without spending an attempt', async () => {
    const user = await newUser();
    const code = await issuedCode(user);
    await prisma.passwordResetCode.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    await expect(reset(user, code)).rejects.toMatchObject(invalidCode);
    expect((await codesFor(user.id))[0]!.attempts).toBe(0);
    expect(await activeTokens(user.id)).toBe(1);
  });

  it('rolls back the code claim and password when token revocation fails', async () => {
    const user = await newUser();
    const code = await issuedCode(user);
    failInsideTransaction('refreshToken', 'updateMany', new Error('simulated revocation failure'));

    await expect(reset(user, code)).rejects.toThrow('Password reset failed: Error');

    expect(await passwordIs(user.id, NEW_PASSWORD)).toBe(false);
    expect(await activeTokens(user.id)).toBe(1);
    expect((await codesFor(user.id))[0]!.usedAt).toBeNull();

    // The code is still usable, so the user can simply try again.
    await expect(reset(user, code)).resolves.toBeUndefined();
  });

  it('removes reset codes when their user is deleted', async () => {
    const user = await newUser();
    await issuedCode(user);

    await prisma.user.delete({ where: { id: user.id } });

    expect(await codesFor(user.id)).toEqual([]);
  });
});
