// Login, refresh, change-password and password-reset interleavings on real
// PostgreSQL, through the HTTP routes. Each case forces one interleaving: a real
// transaction is paused part-way (or bcrypt is paused between verification and the
// transaction), and PostgreSQL is asked whether the other request is waiting on a
// lock. "Control" cases remove the new lock/guard (in the test only, never in the
// application) and must reproduce the old, vulnerable outcome; otherwise the
// guarded cases would prove nothing. Run by `npm run test:db` against fixit-test.
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The mailer is replaced as a whole send function, so no test can reach Brevo.
vi.mock('../../src/services/mail.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/services/mail.service.js')>()),
  sendPasswordResetCode: vi.fn(async () => undefined),
}));

// Real bcrypt, with optional one-shot pauses. `afterVerify` holds a request right
// after bcrypt verified a password (before any transaction); `beforeHash` holds a
// request after it verified and before it hashes the new password, which is still
// before its final transaction.
const hooks = vi.hoisted(() => ({
  afterVerify: undefined as (() => Promise<void>) | undefined,
  beforeHash: undefined as (() => Promise<void>) | undefined,
}));
vi.mock('../../src/services/password.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/password.service.js')>();
  return {
    ...actual,
    verifyPassword: async (password: string, hash: string) => {
      const matches = await actual.verifyPassword(password, hash);
      await hooks.afterVerify?.();
      return matches;
    },
    hashPassword: async (password: string) => {
      await hooks.beforeHash?.();
      return actual.hashPassword(password);
    },
  };
});

import { app } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { prisma } from '../../src/config/prisma.js';
import { hashResetCode } from '../../src/services/passwordReset.service.js';
import {
  assertTestDatabaseSentinel,
  disconnectObserver,
  gate,
  interceptNextTransaction,
  observer,
  outcomeOf,
  pauseAfterLock,
  reachPause,
  releaseAllGatesAndSettle,
  track,
  waitForLockWaiters,
} from './concurrency-helpers.js';
import { createTestUser, deleteTestUsers, disconnectTestPrisma, successData, type TestUser } from './helpers.js';

const actualPasswords = await vi.importActual<typeof import('../../src/services/password.service.js')>(
  '../../src/services/password.service.js',
);

const SECRET = 'db-test-only-reset-secret-at-least-32-characters';
const ORIGINAL_PASSWORD = 'DbTest-only-password-1'; // set by createTestUser
const originalEnv = { ...env };
const createdUserIds: string[] = [];

let logged: string[] = [];

beforeAll(assertTestDatabaseSentinel);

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
  hooks.afterVerify = undefined;
  hooks.beforeHash = undefined;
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
  await releaseAllGatesAndSettle();
  hooks.afterVerify = undefined;
  hooks.beforeHash = undefined;
  vi.restoreAllMocks();
  Object.assign(env, originalEnv);
  await deleteTestUsers(createdUserIds.splice(0));
});

afterAll(async () => {
  await disconnectObserver();
  await disconnectTestPrisma();
});

// --- requests -----------------------------------------------------------------

function send(path: string, body: object, accessToken?: string) {
  const call = request(app).post(`/auth/${path}`);
  if (accessToken) call.set('Authorization', `Bearer ${accessToken}`);
  return track(call.send(body).then((result) => result));
}

type Session = { user: TestUser; accessToken: string; refreshToken: string };
type Reply = Awaited<ReturnType<typeof send>>;

const outcome = (reply: Reply) => outcomeOf(reply);
const INVALID_CREDENTIALS = '401 INVALID_CREDENTIALS';
const REUSED = '401 REFRESH_TOKEN_REUSED';
const INVALID_CODE = '400 INVALID_RESET_CODE';

const login = (user: TestUser, password = ORIGINAL_PASSWORD) =>
  send('login', { email: user.email, password });
const changePassword = (session: Session, newPassword: string, currentPassword = ORIGINAL_PASSWORD) =>
  send('change-password', { currentPassword, newPassword }, session.accessToken);
const refresh = (refreshToken: string) => send('refresh', { refreshToken });
const resetPassword = (user: TestUser, newPassword: string, code = '123456') =>
  send('reset-password', { email: user.email, code, newPassword });

// --- fixtures and state -------------------------------------------------------

// A user with the registration token plus one login session (two active tokens).
async function newSession(): Promise<Session> {
  const { user, accessToken } = await createTestUser();
  createdUserIds.push(user.id);
  const reply = await login(user);
  const { tokens } = successData(reply.body) as { tokens: { refreshToken: string } };
  return { user, accessToken, refreshToken: tokens.refreshToken };
}

const activeTokens = (user: TestUser) =>
  observer.refreshToken.count({ where: { userId: user.id, revokedAt: null } });

async function passwordHashOf(user: TestUser): Promise<string> {
  return (await observer.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash;
}

async function passwordIs(user: TestUser, password: string): Promise<boolean> {
  return actualPasswords.verifyPassword(password, await passwordHashOf(user));
}

function codesFor(user: TestUser) {
  return observer.passwordResetCode.findMany({
    where: { userId: user.id },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
}

function addCode(user: TestUser, code: string, data: { usedAt?: Date } = {}) {
  return observer.passwordResetCode.create({
    data: {
      userId: user.id,
      codeHash: hashResetCode(SECRET, user.id, code),
      expiresAt: new Date(Date.now() + 15 * 60_000),
      ...data,
    },
  });
}

// --- interleaving -------------------------------------------------------------

// Holds the next request right after bcrypt verified its password.
function holdNextVerification() {
  const held = gate();
  hooks.afterVerify = () => {
    hooks.afterVerify = undefined;
    held.arrive();
    return held.released;
  };
  return held;
}

// Holds the next request that hashes a new password (after it verified the old
// one, before its final transaction).
function holdNextHashing() {
  const held = gate();
  hooks.beforeHash = () => {
    hooks.beforeHash = undefined;
    held.arrive();
    return held.released;
  };
  return held;
}

const USER_LOCK_EXCLUSIVE = ['FROM "User"', 'FOR NO KEY UPDATE'];
const USER_LOCK_SHARED = ['FROM "User"', 'FOR SHARE'];
const TOKEN_UPDATE = ['UPDATE', '"RefreshToken"', 'SET'];

// --- scenarios ----------------------------------------------------------------

describe('0. transaction isolation', () => {
  it('runs application transactions at READ COMMITTED, which the lock-then-re-read design relies on', async () => {
    const [row] = await prisma.$transaction((tx) =>
      tx.$queryRaw<Array<{ level: string }>>`SELECT current_setting('transaction_isolation') AS level`,
    );
    expect(row!.level).toBe('read committed');
  });
});

describe('1. change-password racing change-password', () => {
  it('rejects a change that verified a password another change has since replaced', async () => {
    const session = await newSession();
    const heldA = holdNextHashing();
    const changeA = changePassword(session, 'DbTest-password-from-A');
    await reachPause(heldA, changeA);

    expect(outcome(await changePassword(session, 'DbTest-password-from-B'))).toBe('200');
    // Written after B committed, so B did not use it up. Only the rejected A could.
    await addCode(session.user, '654321');
    heldA.release();

    expect(outcome(await changeA)).toBe(INVALID_CREDENTIALS);
    expect(await passwordIs(session.user, 'DbTest-password-from-B')).toBe(true);
    expect(await passwordIs(session.user, 'DbTest-password-from-A')).toBe(false);
    expect(await activeTokens(session.user)).toBe(0);
    // Read straight from PostgreSQL: the rejected change must not have touched it.
    const codes = await codesFor(session.user);
    expect(codes).toHaveLength(1);
    expect(codes[0]!.usedAt).toBeNull();
    expect(logged).toEqual([]);
  });

  // Control: without the locked re-read the stale change silently overwrites.
  it('control: without the re-read the stale change overwrites the newer password', async () => {
    const session = await newSession();
    const staleHash = await passwordHashOf(session.user);
    const heldA = holdNextHashing();
    const changeA = changePassword(session, 'DbTest-password-from-A');
    await reachPause(heldA, changeA);

    expect(outcome(await changePassword(session, 'DbTest-password-from-B'))).toBe('200');
    const unguarded = interceptNextTransaction({ rawQueryResult: [{ passwordHash: staleHash }] });
    heldA.release();

    expect(outcome(await changeA)).toBe('200');
    expect(await passwordIs(session.user, 'DbTest-password-from-A')).toBe(true);
    expect(await passwordIs(session.user, 'DbTest-password-from-B')).toBe(false);
    expect(unguarded.errors).toEqual([]);
  });

  it('makes the second change wait on the user row, then reject it', async () => {
    const session = await newSession();
    const first = pauseAfterLock();
    const changeA = changePassword(session, 'DbTest-password-from-A');
    await reachPause(first, changeA);

    const changeB = changePassword(session, 'DbTest-password-from-B');
    await waitForLockWaiters(USER_LOCK_EXCLUSIVE, 1, changeB);
    first.release();

    expect(outcome(await changeA)).toBe('200');
    expect(outcome(await changeB)).toBe(INVALID_CREDENTIALS);
    expect(await passwordIs(session.user, 'DbTest-password-from-A')).toBe(true);
    expect(await passwordIs(session.user, 'DbTest-password-from-B')).toBe(false);
    expect(logged).toEqual([]);
  });

  it('lets exactly one of two simultaneous changes win', async () => {
    for (let round = 0; round < 3; round += 1) {
      const session = await newSession();

      const replies = await Promise.all([
        changePassword(session, 'DbTest-password-from-A'),
        changePassword(session, 'DbTest-password-from-B'),
      ]);

      expect(replies.map(outcome).sort()).toEqual(['200', INVALID_CREDENTIALS]);
      const winner = outcome(replies[0]!) === '200' ? 'A' : 'B';
      const loser = winner === 'A' ? 'B' : 'A';
      expect(await passwordIs(session.user, `DbTest-password-from-${winner}`)).toBe(true);
      expect(await passwordIs(session.user, `DbTest-password-from-${loser}`)).toBe(false);
    }
    expect(logged).toEqual([]);
  });
});

describe('2. change-password and reset codes', () => {
  it('uses up unused codes of this user only, and keeps earlier usedAt values', async () => {
    const session = await newSession();
    const other = await newSession();
    const earlier = new Date(Date.now() - 3_600_000);
    await addCode(session.user, '111111', { usedAt: earlier });
    await addCode(session.user, '222222');
    await addCode(session.user, '333333');
    await addCode(other.user, '444444');

    expect(outcome(await changePassword(session, 'DbTest-new-password-2'))).toBe('200');

    const mine = await codesFor(session.user);
    expect(mine).toHaveLength(3);
    expect(mine.every((row) => row.usedAt instanceof Date)).toBe(true);
    expect(mine.filter((row) => row.usedAt!.getTime() === earlier.getTime())).toHaveLength(1);
    expect((await codesFor(other.user))[0]!.usedAt).toBeNull();
  });

  it('keeps the codes and the old password when the change is rejected', async () => {
    const session = await newSession();
    await addCode(session.user, '111111');

    expect(outcome(await changePassword(session, 'DbTest-new-password-2', 'wrong-current-password'))).toBe(
      INVALID_CREDENTIALS,
    );

    expect((await codesFor(session.user))[0]!.usedAt).toBeNull();
    expect(await passwordIs(session.user, ORIGINAL_PASSWORD)).toBe(true);
  });

  it('stops a reset that checked its code before the password changed', async () => {
    const session = await newSession();
    await addCode(session.user, '123456');
    const heldReset = holdNextHashing();
    const resetting = resetPassword(session.user, 'DbTest-password-from-reset');
    await reachPause(heldReset, resetting);

    expect(outcome(await changePassword(session, 'DbTest-password-from-change'))).toBe('200');
    heldReset.release();

    expect(outcome(await resetting)).toBe(INVALID_CODE);
    expect(await passwordIs(session.user, 'DbTest-password-from-change')).toBe(true);
    expect(await passwordIs(session.user, 'DbTest-password-from-reset')).toBe(false);
    expect(logged).toEqual([]);
  });

  it('cannot deadlock with a resend that holds the user row, and leaves no usable code', async () => {
    const session = await newSession();
    // Resend holds the user row and has not yet touched the codes.
    const issuing = interceptNextTransaction({ pauseBefore: 'passwordResetCode.updateMany' });
    const resending = send('forgot-password', { email: session.user.email });
    await reachPause(issuing, resending);

    const changing = changePassword(session, 'DbTest-new-password-2');
    await waitForLockWaiters(USER_LOCK_EXCLUSIVE, 1, changing);
    issuing.release();

    expect(outcome(await resending)).toBe('200');
    expect(outcome(await changing)).toBe('200');
    const rows = await codesFor(session.user);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.usedAt).toBeInstanceOf(Date);
    expect(issuing.errors).toEqual([]);
    expect(logged).toEqual([]);
  });
});

describe('3. login racing a password change', () => {
  it('refuses a login whose password was changed after bcrypt verified it', async () => {
    const session = await newSession();
    const held = holdNextVerification();
    const loggingIn = login(session.user);
    await reachPause(held, loggingIn);

    expect(outcome(await changePassword(session, 'DbTest-new-password-2'))).toBe('200');
    held.release();

    expect(outcome(await loggingIn)).toBe(INVALID_CREDENTIALS);
    expect(await activeTokens(session.user)).toBe(0);
    expect(logged).toEqual([]);
  });

  // Control: without the locked re-read the login issues a token the password
  // change can no longer revoke.
  it('control: without the re-read the login survives the password change', async () => {
    const session = await newSession();
    const staleHash = await passwordHashOf(session.user);
    const held = holdNextVerification();
    const loggingIn = login(session.user);
    await reachPause(held, loggingIn);

    expect(outcome(await changePassword(session, 'DbTest-new-password-2'))).toBe('200');
    const unguarded = interceptNextTransaction({ rawQueryResult: [{ passwordHash: staleHash }] });
    held.release();

    expect(outcome(await loggingIn)).toBe('200');
    expect(await activeTokens(session.user)).toBe(1);
    expect(unguarded.errors).toEqual([]);
  });

  it('makes a login wait for an in-flight change, then refuse it', async () => {
    const session = await newSession();
    const changeHeld = pauseAfterLock();
    const changing = changePassword(session, 'DbTest-new-password-2');
    await reachPause(changeHeld, changing);

    const loggingIn = login(session.user);
    await waitForLockWaiters(USER_LOCK_SHARED, 1, loggingIn);
    changeHeld.release();

    expect(outcome(await changing)).toBe('200');
    expect(outcome(await loggingIn)).toBe(INVALID_CREDENTIALS);
    expect(await activeTokens(session.user)).toBe(0);
    expect(logged).toEqual([]);
  });

  it('makes a change wait for an in-flight login, then revoke the token it just issued', async () => {
    const session = await newSession();
    const loginHeld = pauseAfterLock();
    const loggingIn = login(session.user);
    await reachPause(loginHeld, loggingIn);

    const changing = changePassword(session, 'DbTest-new-password-2');
    await waitForLockWaiters(USER_LOCK_EXCLUSIVE, 1, changing);
    loginHeld.release();

    const reply = await loggingIn;
    expect(outcome(reply)).toBe('200');
    expect(outcome(await changing)).toBe('200');
    expect(await activeTokens(session.user)).toBe(0);
    const { tokens } = successData(reply.body) as { tokens: { refreshToken: string } };
    expect(outcome(await refresh(tokens.refreshToken))).toBe(REUSED);
    expect(logged).toEqual([]);
  });

  it('does not make a login wait for another login that holds its shared lock', async () => {
    const session = await newSession();
    const firstHeld = pauseAfterLock(); // the first login now holds FOR SHARE, uncommitted
    const first = login(session.user);
    await reachPause(firstHeld, first);
    let firstDone = false;
    void first.then(() => (firstDone = true));

    // The second login must complete while the first still holds the lock.
    const second = await login(session.user);

    expect(outcome(second)).toBe('200');
    expect(firstDone).toBe(false);
    // Only the second login's token is visible: the first has not committed.
    expect(await activeTokens(session.user)).toBe(2 + 1);

    firstHeld.release();
    expect(outcome(await first)).toBe('200');
    expect(await activeTokens(session.user)).toBe(2 + 2);
    expect(logged).toEqual([]);
  });

  it('does not make simultaneous logins wait for each other', async () => {
    const session = await newSession();

    const replies = await Promise.all(Array.from({ length: 5 }, () => login(session.user)));

    expect(replies.map(outcome)).toEqual(Array(5).fill('200'));
    expect(await activeTokens(session.user)).toBe(2 + 5);
    expect(logged).toEqual([]);
  });
});

describe('5. login and refresh racing a password reset', () => {
  const RESET_PASSWORD = 'DbTest-password-from-reset';

  it('reset holds the user lock first: the login waits, then rejects the old password', async () => {
    const session = await newSession();
    await addCode(session.user, '123456');
    const resetHeld = pauseAfterLock();
    const resetting = resetPassword(session.user, RESET_PASSWORD);
    await reachPause(resetHeld, resetting);

    const loggingIn = login(session.user); // bcrypt accepts the old password
    await waitForLockWaiters(USER_LOCK_SHARED, 1, loggingIn);
    resetHeld.release();

    expect(outcome(await resetting)).toBe('200');
    expect(outcome(await loggingIn)).toBe(INVALID_CREDENTIALS);
    expect(await activeTokens(session.user)).toBe(0);
    expect(await passwordIs(session.user, RESET_PASSWORD)).toBe(true);
    expect(logged).toEqual([]);
  });

  it('login holds FOR SHARE first: the reset waits, then revokes the new token', async () => {
    const session = await newSession();
    await addCode(session.user, '123456');
    const loginHeld = pauseAfterLock();
    const loggingIn = login(session.user);
    await reachPause(loginHeld, loggingIn);

    const resetting = resetPassword(session.user, RESET_PASSWORD);
    await waitForLockWaiters(USER_LOCK_EXCLUSIVE, 1, resetting);
    loginHeld.release();

    const reply = await loggingIn;
    expect(outcome(reply)).toBe('200');
    expect(outcome(await resetting)).toBe('200');
    expect(await activeTokens(session.user)).toBe(0);
    const { tokens } = successData(reply.body) as { tokens: { refreshToken: string } };
    expect(outcome(await refresh(tokens.refreshToken))).toBe(REUSED);
    expect(logged).toEqual([]);
  });

  it('reset holds the user lock first: the refresh waits, then is rejected without a successor', async () => {
    const session = await newSession();
    await addCode(session.user, '123456');
    const resetHeld = pauseAfterLock();
    const resetting = resetPassword(session.user, RESET_PASSWORD);
    await reachPause(resetHeld, resetting);

    const rotating = refresh(session.refreshToken);
    await waitForLockWaiters(USER_LOCK_SHARED, 1, rotating);
    resetHeld.release();

    expect(outcome(await resetting)).toBe('200');
    expect(outcome(await rotating)).toBe(REUSED);
    expect(await activeTokens(session.user)).toBe(0);
    expect(logged).toEqual([]);
  });

  it('refresh holds FOR SHARE first: the reset waits, then revokes the successor', async () => {
    const session = await newSession();
    await addCode(session.user, '123456');
    const rotationHeld = pauseAfterLock();
    const rotating = refresh(session.refreshToken);
    await reachPause(rotationHeld, rotating);

    const resetting = resetPassword(session.user, RESET_PASSWORD);
    await waitForLockWaiters(USER_LOCK_EXCLUSIVE, 1, resetting);
    rotationHeld.release();

    const reply = await rotating;
    expect(outcome(reply)).toBe('200');
    expect(outcome(await resetting)).toBe('200');
    expect(await activeTokens(session.user)).toBe(0);
    const { tokens } = successData(reply.body) as { tokens: { refreshToken: string } };
    expect(outcome(await refresh(tokens.refreshToken))).toBe(REUSED);
    expect(logged).toEqual([]);
  });
});

describe('6. change-password racing a password reset', () => {
  const RESET_PASSWORD = 'DbTest-password-from-reset';

  it('reset commits while the change waits after its password check: the change is rejected', async () => {
    const session = await newSession();
    await addCode(session.user, '123456');
    const held = holdNextVerification();
    const changing = changePassword(session, 'DbTest-password-from-change');
    await reachPause(held, changing); // current password verified, nothing locked yet

    expect(outcome(await resetPassword(session.user, RESET_PASSWORD))).toBe('200');
    held.release();

    expect(outcome(await changing)).toBe(INVALID_CREDENTIALS);
    expect(await passwordIs(session.user, RESET_PASSWORD)).toBe(true);
    expect(await passwordIs(session.user, 'DbTest-password-from-change')).toBe(false);
    expect(await activeTokens(session.user)).toBe(0);
    expect(logged).toEqual([]);
  });

  it('reset holds the user lock while the change waits for it: the change is rejected', async () => {
    const session = await newSession();
    await addCode(session.user, '123456');
    const resetHeld = pauseAfterLock();
    const resetting = resetPassword(session.user, RESET_PASSWORD);
    await reachPause(resetHeld, resetting);

    const changing = changePassword(session, 'DbTest-password-from-change');
    await waitForLockWaiters(USER_LOCK_EXCLUSIVE, 1, changing);
    resetHeld.release();

    expect(outcome(await resetting)).toBe('200');
    expect(outcome(await changing)).toBe(INVALID_CREDENTIALS);
    expect(await passwordIs(session.user, RESET_PASSWORD)).toBe(true);
    expect(await passwordIs(session.user, 'DbTest-password-from-change')).toBe(false);
    expect(await activeTokens(session.user)).toBe(0);
    expect(logged).toEqual([]);
  });
});

describe('4. refresh racing a password change', () => {
  it('lets a rotation that holds the user lock finish, then revokes its successor', async () => {
    const session = await newSession();
    const rotationHeld = pauseAfterLock();
    const rotating = refresh(session.refreshToken);
    await reachPause(rotationHeld, rotating);

    const changing = changePassword(session, 'DbTest-new-password-2');
    await waitForLockWaiters(USER_LOCK_EXCLUSIVE, 1, changing);
    rotationHeld.release();

    const reply = await rotating;
    expect(outcome(reply)).toBe('200');
    expect(outcome(await changing)).toBe('200');
    expect(await activeTokens(session.user)).toBe(0);
    const { tokens } = successData(reply.body) as { tokens: { refreshToken: string } };
    expect(outcome(await refresh(tokens.refreshToken))).toBe(REUSED);
    expect(logged).toEqual([]);
  });

  it('makes a rotation wait for an in-flight change, then reject it without a successor', async () => {
    const session = await newSession();
    const changeHeld = pauseAfterLock();
    const changing = changePassword(session, 'DbTest-new-password-2');
    await reachPause(changeHeld, changing);

    const rotating = refresh(session.refreshToken);
    await waitForLockWaiters(USER_LOCK_SHARED, 1, rotating);
    changeHeld.release();

    expect(outcome(await changing)).toBe('200');
    expect(outcome(await rotating)).toBe(REUSED);
    expect(await activeTokens(session.user)).toBe(0);
    expect(logged).toEqual([]);
  });

  // Control: without the user lock, the successor is created after the password
  // change's revocation statement took its snapshot, and survives it.
  it('control: without the user lock the successor survives the password change', async () => {
    const session = await newSession();
    const unlocked = interceptNextTransaction({ rawQueryResult: [], pauseBefore: 'refreshToken.create' });
    const rotating = refresh(session.refreshToken);
    await reachPause(unlocked, rotating);

    const changing = changePassword(session, 'DbTest-new-password-2');
    await waitForLockWaiters(TOKEN_UPDATE, 1, changing);
    unlocked.release();

    expect(outcome(await rotating)).toBe('200');
    expect(outcome(await changing)).toBe('200');
    expect(await activeTokens(session.user)).toBe(1);
    expect(unlocked.errors).toEqual([]);
  });

  it('keeps the conditional rotation: of simultaneous refreshes with one token exactly one wins', async () => {
    for (let round = 0; round < 3; round += 1) {
      const session = await newSession();

      const replies = await Promise.all(Array.from({ length: 4 }, () => refresh(session.refreshToken)));

      expect(replies.map(outcome).sort()).toEqual(['200', REUSED, REUSED, REUSED]);
      // The loser revokes the family, so even the winner's successor is dead.
      await vi.waitFor(async () => expect(await activeTokens(session.user)).toBe(1), { timeout: 4_000 });
    }
    expect(logged).toEqual([]);
  });
});
