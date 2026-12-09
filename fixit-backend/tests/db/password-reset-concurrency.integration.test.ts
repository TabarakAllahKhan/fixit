// Forgot Password under concurrency, on real PostgreSQL, through the HTTP routes.
// Most cases force one interleaving: a real transaction is paused part-way and
// PostgreSQL is asked whether the other request is waiting on a lock. The
// "fired together" cases leave the order to chance.
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The mailer is replaced as a whole send function, so no test can reach Brevo.
const mail = vi.hoisted(() => ({ sent: [] as Array<{ to: string; code: string }> }));
vi.mock('../../src/services/mail.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/services/mail.service.js')>()),
  sendPasswordResetCode: vi.fn(async (message: { to: string; code: string }) => {
    mail.sent.push(message);
  }),
}));

// Real bcrypt, with an optional pause. Reset hashes after it has checked the code
// and before its final transaction, so this holds resets exactly there.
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

import { app } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { prisma } from '../../src/config/prisma.js';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { verifyPassword } from '../../src/services/password.service.js';
import { createTestUser, deleteTestUsers, disconnectTestPrisma, type TestUser } from './helpers.js';

const SECRET = 'db-test-only-reset-secret-at-least-32-characters';
const NEW_PASSWORD = 'DbTest-new-password-2';
const originalEnv = { ...env };
const createdUserIds: string[] = [];

// A second client holds locks and watches pg_stat_activity, so doing that never
// takes a connection from the application's pool. DATABASE_URL has already
// passed the fixit-test guard in setup-db-env.ts.
const observer = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL!, max: 3 }),
});

// Anything the server logs during a test: a 500, or a resend whose transaction
// failed (it still answers 200).
let logged: string[] = [];
let gates: Array<() => void> = [];
let started: Array<Promise<unknown>> = [];

beforeAll(async () => {
  const [sentinel] = await observer.$queryRaw<Array<{ count: number }>>`
    SELECT count(*)::int AS count FROM "_fixit_test_sentinel" WHERE marker = 'fixit-test-phase4a'
  `;
  if (sentinel?.count !== 1) throw new Error('Refusing to write: fixit-test sentinel not found');
});

beforeEach(async () => {
  Object.assign(env, originalEnv, {
    PASSWORD_RESET_HMAC_SECRET: SECRET,
    PASSWORD_RESET_MIN_RESPONSE_MS: 0,
    PASSWORD_RESET_CODE_TTL_MINUTES: 15,
    PASSWORD_RESET_MAX_ATTEMPTS: 5,
    PASSWORD_RESET_RESEND_COOLDOWN_SECONDS: 60,
    PASSWORD_RESET_MAX_PER_HOUR: 5,
    // The limiter has its own tests; here it would stop requests reaching PostgreSQL.
    RATE_LIMIT_ENABLED: false,
  });
  mail.sent.length = 0;
  hashing.pause = undefined;
  logged = [];
  for (const method of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    });
  }
  // Open the pool first, so connection setup is not mistaken for lock waiting.
  await Promise.all(Array.from({ length: 10 }, () => prisma.$queryRaw`SELECT 1`));
});

afterEach(async () => {
  // A failed assertion must not leave a transaction paused.
  for (const release of gates.splice(0)) release();
  await Promise.allSettled(started.splice(0));
  hashing.pause = undefined;
  vi.restoreAllMocks();
  Object.assign(env, originalEnv);
  await deleteTestUsers(createdUserIds.splice(0));
});

afterAll(async () => {
  await disconnectTestPrisma(observer);
  await disconnectTestPrisma();
});

// --- requests -----------------------------------------------------------------

// supertest sends only when subscribed to; `then` starts the request now.
function post(path: string, body: object) {
  const response = request(app).post(`/auth/${path}`).send(body).then((result) => result);
  started.push(response);
  return response;
}

const verify = (user: TestUser, code: string) => post('verify-reset-code', { email: user.email, code });
const reset = (user: TestUser, code: string, newPassword = NEW_PASSWORD) =>
  post('reset-password', { email: user.email, code, newPassword });
const resend = (user: TestUser) => post('forgot-password', { email: user.email });

type Reply = Awaited<ReturnType<typeof post>>;
const outcome = (reply: Reply) =>
  reply.status === 200 ? '200' : `${reply.status} ${(reply.body as { error?: { code?: string } }).error?.code}`;
const INVALID = '400 INVALID_RESET_CODE';

// --- fixtures and state -------------------------------------------------------

const wrongCode = (code: string) => (code === '000000' ? '000001' : '000000');

async function newUser(): Promise<TestUser> {
  const { user } = await createTestUser();
  createdUserIds.push(user.id);
  return user;
}

async function issuedCode(user: TestUser): Promise<string> {
  const before = mail.sent.length;
  expect(outcome(await resend(user))).toBe('200');
  if (mail.sent.length !== before + 1) throw new Error('Expected a reset code to be issued');
  return mail.sent.at(-1)!.code;
}

// Moves existing codes past the resend cooldown.
async function ageCodes(user: TestUser): Promise<void> {
  await prisma.passwordResetCode.updateMany({
    where: { userId: user.id },
    data: { createdAt: new Date(Date.now() - 61_000) },
  });
}

// A user holding one code that a resend is now allowed to replace.
async function userWithCode(): Promise<{ user: TestUser; code: string }> {
  const user = await newUser();
  const code = await issuedCode(user);
  await ageCodes(user);
  return { user, code };
}

function codesFor(user: TestUser) {
  return observer.passwordResetCode.findMany({
    where: { userId: user.id },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
}

async function accountState(user: TestUser, password = NEW_PASSWORD) {
  const row = await observer.user.findUniqueOrThrow({ where: { id: user.id } });
  return {
    changed: await verifyPassword(password, row.passwordHash),
    activeTokens: await observer.refreshToken.count({ where: { userId: user.id, revokedAt: null } }),
  };
}

const UNCHANGED = { changed: false, activeTokens: 1 };
const RESET_DONE = { changed: true, activeTokens: 0 };

// --- interleaving -------------------------------------------------------------

function gate() {
  let release!: () => void;
  let arrive!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  const reached = new Promise<void>((resolve) => (arrive = resolve));
  gates.push(release);
  return { reached, released, arrive, release };
}

// Holds the next `count` resets between their code check and final transaction.
function holdResets(count = 1) {
  const held = gate();
  let arrived = 0;
  hashing.pause = () => {
    arrived += 1;
    if (arrived === count) held.arrive();
    return held.released;
  };
  return held;
}

// Runs the next interactive transaction for real, optionally pausing before one
// of its statements, or skipping its raw lock statement. Records what PostgreSQL
// rejects inside it.
function interceptNextTransaction(options: { pauseBefore?: string; skipRawQueries?: boolean }) {
  const held = gate();
  const errors: string[] = [];
  const realTransaction = prisma.$transaction.bind(prisma) as (
    callback: (tx: object) => Promise<unknown>,
  ) => Promise<unknown>;

  const wrap = (name: string, call: (...args: unknown[]) => unknown) => async (...args: unknown[]) => {
    if (name === '$queryRaw' && options.skipRawQueries) return [];
    if (name === options.pauseBefore) {
      held.arrive();
      await held.released;
    }
    try {
      return await call(...args);
    } catch (error) {
      const { name: kind, code, message } = error as { name: string; code?: string; message: string };
      errors.push(`${kind} ${code ?? ''}${/deadlock|40P01/i.test(message) ? ' deadlock' : ''}`);
      throw error;
    }
  };

  const proxy = (target: object, prefix: string): object =>
    new Proxy(target, {
      get(object, property) {
        const value = Reflect.get(object, property) as unknown;
        const name = `${prefix}${String(property)}`;
        if (typeof value === 'function') return wrap(name, value.bind(object));
        return value && typeof value === 'object' ? proxy(value, `${name}.`) : value;
      },
    });

  vi.spyOn(prisma, '$transaction').mockImplementationOnce(((callback: (tx: object) => Promise<unknown>) =>
    realTransaction((tx) => callback(proxy(tx, '')))) as never);

  return { reached: held.reached, release: held.release, errors };
}

// Asks PostgreSQL which statements are waiting on a lock, until `count` match.
async function waitForLockWaiters(fragments: string[], count = 1): Promise<void> {
  await vi.waitFor(
    async () => {
      const rows = await observer.$queryRaw<Array<{ query: string }>>`
        SELECT query FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'
      `;
      const matching = rows.filter((row) => fragments.every((fragment) => row.query.includes(fragment)));
      expect(matching.length).toBeGreaterThanOrEqual(count);
    },
    { timeout: 4_000, interval: 50 },
  );
}

// Holds one code row from outside the application until `release` is called.
async function holdCodeRow(codeId: string) {
  const held = gate();
  const done = observer.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "PasswordResetCode" WHERE "id" = ${codeId}::uuid FOR UPDATE`;
      held.arrive();
      await held.released;
    },
    { timeout: 15_000 },
  );
  started.push(done);
  await held.reached;
  return { release: held.release, done };
}

const USER_LOCK = ['FROM "User"', 'FOR NO KEY UPDATE'];
const CODE_LOCK = ['FROM "PasswordResetCode"', 'FOR UPDATE'];
const CODE_UPDATE = ['UPDATE', '"PasswordResetCode"', 'SET'];

// --- scenarios ----------------------------------------------------------------

describe('1. parallel wrong guesses', () => {
  it('counts exactly five when eight verifications queue on the code row', async () => {
    const { user, code } = await userWithCode();
    const holder = await holdCodeRow((await codesFor(user))[0]!.id);

    const guesses = Array.from({ length: 8 }, () => verify(user, wrongCode(code)));
    await waitForLockWaiters(CODE_LOCK, 8);
    holder.release();
    await holder.done;

    expect((await Promise.all(guesses)).map(outcome)).toEqual(Array(8).fill(INVALID));
    expect((await codesFor(user))[0]).toMatchObject({ attempts: 5, usedAt: null });
    expect(outcome(await verify(user, code))).toBe(INVALID);
    expect(outcome(await reset(user, code))).toBe(INVALID);
    expect((await codesFor(user))[0]!.attempts).toBe(5);
    expect(await accountState(user)).toEqual(UNCHANGED);
    expect(logged).toEqual([]);
  });

  it('counts exactly five when verify and reset guesses are fired together', async () => {
    const { user, code } = await userWithCode();

    const guesses = [
      ...Array.from({ length: 4 }, () => verify(user, wrongCode(code))),
      ...Array.from({ length: 4 }, () => reset(user, wrongCode(code))),
    ];

    expect((await Promise.all(guesses)).map(outcome)).toEqual(Array(8).fill(INVALID));
    expect((await codesFor(user))[0]).toMatchObject({ attempts: 5, usedAt: null });
    expect(await accountState(user)).toEqual(UNCHANGED);
    expect(logged).toEqual([]);
  });
});

describe('2. verification followed by reset', () => {
  it('changes nothing on verify, then resets with the same code', async () => {
    const { user, code } = await userWithCode();
    const before = await codesFor(user);

    expect(outcome(await verify(user, code))).toBe('200');
    expect(await codesFor(user)).toEqual(before);
    expect(await accountState(user)).toEqual(UNCHANGED);

    expect(outcome(await reset(user, code))).toBe('200');
    expect((await codesFor(user))[0]).toMatchObject({ attempts: 1, usedAt: expect.any(Date) });
    expect(await accountState(user)).toEqual(RESET_DONE);
    expect(outcome(await verify(user, code))).toBe(INVALID);
    expect(logged).toEqual([]);
  });

  it('keeps a correct fifth try usable by reset', async () => {
    const { user, code } = await userWithCode();
    for (let index = 0; index < 4; index += 1) {
      expect(outcome(await verify(user, wrongCode(code)))).toBe(INVALID);
    }

    expect(outcome(await verify(user, code))).toBe('200');
    expect((await codesFor(user))[0]!.attempts).toBe(4);
    expect(outcome(await reset(user, code))).toBe('200');

    expect((await codesFor(user))[0]!.attempts).toBe(5);
    expect(await accountState(user)).toEqual(RESET_DONE);
    expect(logged).toEqual([]);
  });
});

describe('3. verification racing reset', () => {
  it.each([
    ['a correct', (code: string) => code, '200', 1],
    ['a wrong', wrongCode, INVALID, 2],
  ])('makes the reset claim wait for %s verification', async (_label, guess, expected, attempts) => {
    const { user, code } = await userWithCode();
    const heldReset = holdResets();
    const resetting = reset(user, code);
    await heldReset.reached;

    // Hold verify right after it has taken the code-row lock.
    const locked = pauseAfterLock();
    const checking = verify(user, guess(code));
    await locked.reached;
    heldReset.release();
    await waitForLockWaiters(CODE_UPDATE);
    locked.release();

    expect(outcome(await checking)).toBe(expected);
    expect(outcome(await resetting)).toBe('200');
    expect((await codesFor(user))[0]).toMatchObject({ attempts, usedAt: expect.any(Date) });
    expect(await accountState(user)).toEqual(RESET_DONE);
    expect(logged).toEqual([]);
  });

  it('rejects a verification that waited for the reset to commit', async () => {
    const { user, code } = await userWithCode();
    const heldReset = holdResets();
    const resetting = reset(user, code);
    await heldReset.reached;
    // Pause the final transaction after it has claimed the code.
    const claimed = interceptNextTransaction({ pauseBefore: 'user.updateMany' });
    heldReset.release();
    await claimed.reached;

    const checking = verify(user, code);
    await waitForLockWaiters(CODE_LOCK);
    claimed.release();

    expect(outcome(await resetting)).toBe('200');
    expect(outcome(await checking)).toBe(INVALID);
    expect((await codesFor(user))[0]).toMatchObject({ attempts: 1, usedAt: expect.any(Date) });
    expect(await accountState(user)).toEqual(RESET_DONE);
    expect(claimed.errors).toEqual([]);
    expect(logged).toEqual([]);
  });

  it('stays consistent when fired together', async () => {
    for (let round = 0; round < 3; round += 1) {
      const { user, code } = await userWithCode();

      const [checked, changed] = await Promise.all([verify(user, code), reset(user, code)]);

      expect(['200', INVALID]).toContain(outcome(checked));
      expect(outcome(changed)).toBe('200');
      expect((await codesFor(user))[0]).toMatchObject({ attempts: 1, usedAt: expect.any(Date) });
      expect(await accountState(user)).toEqual(RESET_DONE);
    }
    expect(logged).toEqual([]);
  });
});

// Pauses the next transaction immediately after its raw lock statement returns.
function pauseAfterLock() {
  const held = gate();
  const realTransaction = prisma.$transaction.bind(prisma) as (
    callback: (tx: object) => Promise<unknown>,
  ) => Promise<unknown>;

  vi.spyOn(prisma, '$transaction').mockImplementationOnce(((callback: (tx: object) => Promise<unknown>) =>
    realTransaction((tx) =>
      callback(
        new Proxy(tx, {
          get(client, property) {
            const value = Reflect.get(client, property) as unknown;
            if (property !== '$queryRaw') return value;
            return async (...args: unknown[]) => {
              const result = await (value as (...input: unknown[]) => Promise<unknown>).apply(client, args);
              held.arrive();
              await held.released;
              return result;
            };
          },
        }),
      ),
    )) as never);

  return held;
}

describe('4. verification racing resend', () => {
  it.each([
    ['a correct', (code: string) => code, '200', 0],
    ['a wrong', wrongCode, INVALID, 1],
  ])('makes the resend wait for %s verification', async (_label, guess, expected, attempts) => {
    const { user, code } = await userWithCode();
    const locked = pauseAfterLock();
    const checking = verify(user, guess(code));
    await locked.reached;

    const resending = resend(user);
    await waitForLockWaiters(CODE_UPDATE);
    locked.release();

    expect(outcome(await checking)).toBe(expected);
    expect(outcome(await resending)).toBe('200');
    const [older, newer] = await codesFor(user);
    expect(older).toMatchObject({ attempts, usedAt: expect.any(Date) });
    expect(newer).toMatchObject({ attempts: 0, usedAt: null });
    expect(mail.sent).toHaveLength(2);
    expect(logged).toEqual([]);
  });

  it('rejects a verification that waited for the resend to commit', async () => {
    const { user, code } = await userWithCode();
    // Paused after the old code is superseded, before the new one is created.
    const superseded = interceptNextTransaction({ pauseBefore: 'passwordResetCode.create' });
    const resending = resend(user);
    await superseded.reached;

    const checking = verify(user, code);
    await waitForLockWaiters(CODE_LOCK);
    superseded.release();

    expect(outcome(await resending)).toBe('200');
    expect(outcome(await checking)).toBe(INVALID);
    const [older, newer] = await codesFor(user);
    expect(older).toMatchObject({ attempts: 0, usedAt: expect.any(Date) });
    expect(newer).toMatchObject({ attempts: 0, usedAt: null });
    expect(superseded.errors).toEqual([]);
    expect(logged).toEqual([]);
  });

  it('stays consistent when fired together', async () => {
    for (let round = 0; round < 3; round += 1) {
      const { user, code } = await userWithCode();

      const [checked, resent] = await Promise.all([verify(user, code), resend(user)]);

      expect(['200', INVALID]).toContain(outcome(checked));
      expect(outcome(resent)).toBe('200');
      const [older, newer] = await codesFor(user);
      expect(older).toMatchObject({ attempts: 0, usedAt: expect.any(Date) });
      expect(newer!.usedAt).toBeNull();
      expect(newer!.attempts).toBeLessThanOrEqual(1);
    }
    expect(logged).toEqual([]);
  });
});

describe('5. reset racing resend', () => {
  it('makes the resend wait on the user row while reset holds it', async () => {
    const { user, code } = await userWithCode();
    const heldReset = holdResets();
    const resetting = reset(user, code);
    await heldReset.reached;
    const claimed = interceptNextTransaction({ pauseBefore: 'user.updateMany' });
    heldReset.release();
    await claimed.reached;

    const resending = resend(user);
    await waitForLockWaiters(USER_LOCK);
    claimed.release();

    expect(outcome(await resetting)).toBe('200');
    expect(outcome(await resending)).toBe('200');
    const [older, newer] = await codesFor(user);
    expect(older).toMatchObject({ attempts: 1, usedAt: expect.any(Date) });
    expect(newer).toMatchObject({ attempts: 0, usedAt: null });
    expect(await accountState(user)).toEqual(RESET_DONE);
    expect(claimed.errors).toEqual([]);
    expect(logged).toEqual([]);
  });

  it('makes the reset wait on the user row while resend holds it, without deadlock', async () => {
    const { user, code } = await userWithCode();
    const heldReset = holdResets();
    const resetting = reset(user, code);
    await heldReset.reached;
    // Resend holds the user row and has not yet touched the code.
    const issuing = interceptNextTransaction({ pauseBefore: 'passwordResetCode.updateMany' });
    const resending = resend(user);
    await issuing.reached;

    heldReset.release();
    await waitForLockWaiters(USER_LOCK);
    issuing.release();

    expect(outcome(await resending)).toBe('200');
    expect(outcome(await resetting)).toBe(INVALID);
    const [older, newer] = await codesFor(user);
    expect(older).toMatchObject({ attempts: 1, usedAt: expect.any(Date) });
    expect(newer).toMatchObject({ attempts: 0, usedAt: null });
    expect(await accountState(user)).toEqual(UNCHANGED);
    expect(issuing.errors).toEqual([]);
    expect(logged).toEqual([]);
  });

  // Control: the same interleaving with reset's user lock removed (here only, not
  // in the application) must deadlock. Otherwise the test above proves nothing.
  it('deadlocks in that interleaving if reset skips the user lock', async () => {
    const { user, code } = await userWithCode();
    const heldReset = holdResets();
    const resetting = reset(user, code);
    await heldReset.reached;
    const issuing = interceptNextTransaction({ pauseBefore: 'passwordResetCode.updateMany' });
    const resending = resend(user);
    await issuing.reached;

    const unlocked = interceptNextTransaction({ skipRawQueries: true });
    heldReset.release();
    await waitForLockWaiters(['UPDATE', '"User"', 'passwordHash']);
    issuing.release();
    const [resent, changed] = await Promise.all([resending, resetting]);

    const errors = [...issuing.errors, ...unlocked.errors];
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/deadlock|P2034/);
    // PostgreSQL chooses the victim.
    expect(outcome(resent)).toBe('200');
    expect(outcome(changed)).toBe(issuing.errors.length === 1 ? '200' : '500 INTERNAL_ERROR');
    process.stdout.write(
      `[control] deadlock victim: ${issuing.errors.length === 1 ? 'resend' : 'reset'} (${errors[0]})\n`,
    );
  });

  it('stays consistent when fired together', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { user, code } = await userWithCode();

      const [changed, resent] = await Promise.all([reset(user, code), resend(user)]);

      expect(['200', INVALID]).toContain(outcome(changed));
      expect(outcome(resent)).toBe('200');
      const rows = await codesFor(user);
      expect(rows).toHaveLength(2);
      expect(rows.filter((row) => row.usedAt === null).map((row) => row.id)).toEqual([rows[1]!.id]);
      expect(await accountState(user)).toEqual(outcome(changed) === '200' ? RESET_DONE : UNCHANGED);
    }
    expect(logged).toEqual([]);
  });
});

describe('6. replaced codes', () => {
  it('cannot verify or reset once a resend has committed', async () => {
    const { user, code } = await userWithCode();
    const newCode = await issuedCode(user);
    expect(newCode).not.toBe(code);

    expect(outcome(await verify(user, code))).toBe(INVALID);
    expect(outcome(await reset(user, code))).toBe(INVALID);

    expect(await accountState(user)).toEqual(UNCHANGED);
    // Both stale tries count against the current code.
    const [older, newer] = await codesFor(user);
    expect(older!.usedAt).toBeInstanceOf(Date);
    expect(newer).toMatchObject({ attempts: 2, usedAt: null });
    expect(logged).toEqual([]);
  });

  it('cannot finish a reset that checked the code before it was replaced', async () => {
    const { user, code } = await userWithCode();
    const heldReset = holdResets();
    const resetting = reset(user, code);
    await heldReset.reached;

    expect(outcome(await resend(user))).toBe('200');
    heldReset.release();

    expect(outcome(await resetting)).toBe(INVALID);
    expect(await accountState(user)).toEqual(UNCHANGED);
    const [older, newer] = await codesFor(user);
    expect(older).toMatchObject({ attempts: 1, usedAt: expect.any(Date) });
    expect(newer).toMatchObject({ attempts: 0, usedAt: null });
    expect(logged).toEqual([]);
  });
});

describe('7. concurrent resets with one code', () => {
  it('lets exactly one of four resets that all passed the code check commit', async () => {
    const { user, code } = await userWithCode();
    const held = holdResets(4);
    const passwords = ['A', 'B', 'C', 'D'].map((name) => `DbTest-winner-password-${name}`);
    const resets = passwords.map((password) => reset(user, code, password));
    await held.reached;
    held.release();

    const outcomes = (await Promise.all(resets)).map(outcome);
    expect([...outcomes].sort()).toEqual(['200', INVALID, INVALID, INVALID]);
    for (const [index, password] of passwords.entries()) {
      expect((await accountState(user, password)).changed).toBe(outcomes[index] === '200');
    }
    expect((await accountState(user)).activeTokens).toBe(0);
    expect(await codesFor(user)).toEqual([
      expect.objectContaining({ attempts: 4, usedAt: expect.any(Date) }),
    ]);
    expect(logged).toEqual([]);
  });
});
