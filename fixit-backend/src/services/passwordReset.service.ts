import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import type {
  ForgotPasswordInput,
  ResetPasswordInput,
  VerifyResetCodeInput,
} from '../validators/auth.validator.js';
import { HttpError } from '../utils/httpError.js';
import { logPasswordResetEvent, MailDeliveryError, sendPasswordResetCode } from './mail.service.js';
import { hashPassword } from './password.service.js';

const HOUR_MS = 60 * 60 * 1000;

export function passwordResetUnavailableError(): HttpError {
  return new HttpError(503, 'PASSWORD_RESET_UNAVAILABLE', 'Password reset is not available right now');
}

// One error for an unknown email and for a wrong, expired, used or locked code,
// so the response cannot be used to find registered accounts.
function invalidResetCodeError(): HttpError {
  return new HttpError(400, 'INVALID_RESET_CODE', 'The code is invalid or has expired');
}

function requireSecret(): string {
  if (!env.PASSWORD_RESET_HMAC_SECRET) {
    throw passwordResetUnavailableError();
  }
  return env.PASSWORD_RESET_HMAC_SECRET;
}

// Bound to the user id so a stored hash is useless against any other account.
// A keyed hash matters: six digits could be brute-forced from a plain hash.
export function hashResetCode(secret: string, userId: string, code: string): string {
  return createHmac('sha256', secret).update(`${userId}:${code}`).digest('hex');
}

function hashesMatch(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(actual, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

// Database errors can quote query arguments, so only the error name and Prisma
// code are allowed to reach the server log.
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'UNKNOWN';
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? `${error.name} ${code}` : error.name;
}

// Holds a reply back to the floor so timing does not reveal accounts.
async function padResponse(startedAt: number): Promise<void> {
  const remaining = env.PASSWORD_RESET_MIN_RESPONSE_MS - (Date.now() - startedAt);
  if (remaining > 0) await delay(remaining);
}

// Returns the new code, or null when the cooldown or hourly cap blocks a send.
async function issueCode(userId: string, secret: string): Promise<string | null> {
  return prisma.$transaction(async (tx) => {
    // Serialises concurrent requests for one account, so the limits below cannot
    // be raced and only one code is ever active. NO KEY UPDATE leaves inserts
    // that reference this user unblocked.
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR NO KEY UPDATE`;

    const now = Date.now();
    const recent = await tx.passwordResetCode.count({
      where: {
        userId,
        createdAt: { gt: new Date(now - env.PASSWORD_RESET_RESEND_COOLDOWN_SECONDS * 1000) },
      },
    });
    if (recent > 0) return null;

    const lastHour = await tx.passwordResetCode.count({
      where: { userId, createdAt: { gt: new Date(now - HOUR_MS) } },
    });
    if (lastHour >= env.PASSWORD_RESET_MAX_PER_HOUR) return null;

    // A newer code supersedes every earlier one.
    await tx.passwordResetCode.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date(now) },
    });

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await tx.passwordResetCode.create({
      data: {
        userId,
        codeHash: hashResetCode(secret, userId, code),
        createdAt: new Date(now),
        expiresAt: new Date(now + env.PASSWORD_RESET_CODE_TTL_MINUTES * 60 * 1000),
      },
    });

    return code;
  });
}

// Resolves the same way whether or not the account exists, whether a code was
// sent, and whether delivery worked. The caller always answers with one message.
export async function requestPasswordReset({ email }: ForgotPasswordInput): Promise<void> {
  const secret = requireSecret();
  const startedAt = Date.now();

  try {
    let user: { id: string } | null;
    try {
      user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    } catch (error) {
      // This fails for known and unknown emails alike, so a 500 reveals nothing.
      throw new Error(`Password reset lookup failed: ${describeError(error)}`);
    }

    if (!user) return;

    // Anything that fails from here on only happens for a real account, so it
    // must not change the reply.
    try {
      const code = await issueCode(user.id, secret);
      if (code === null) return;

      await sendPasswordResetCode({ to: email, code, ttlMinutes: env.PASSWORD_RESET_CODE_TTL_MINUTES });
    } catch (error) {
      if (error instanceof MailDeliveryError) {
        logPasswordResetEvent('password_reset_mail_failed', error.reason);
      } else {
        // Storing the code failed, so no mail was attempted.
        console.warn(`Password reset email not sent: ${describeError(error)}`);
      }
    }
  } finally {
    await padResponse(startedAt);
  }
}

async function applyReset(input: ResetPasswordInput, secret: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (!user) throw invalidResetCodeError();

  const stored = await prisma.passwordResetCode.findFirst({
    where: { userId: user.id, usedAt: null, expiresAt: { gt: new Date() } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, codeHash: true },
  });
  if (!stored) throw invalidResetCodeError();

  // Consume an attempt BEFORE comparing. The conditional update is atomic, so
  // parallel guesses cannot exceed the limit.
  const consumed = await prisma.passwordResetCode.updateMany({
    where: {
      id: stored.id,
      usedAt: null,
      expiresAt: { gt: new Date() },
      attempts: { lt: env.PASSWORD_RESET_MAX_ATTEMPTS },
    },
    data: { attempts: { increment: 1 } },
  });
  if (consumed.count !== 1) throw invalidResetCodeError();

  if (!hashesMatch(stored.codeHash, hashResetCode(secret, user.id, input.code))) {
    throw invalidResetCodeError();
  }

  const passwordHash = await hashPassword(input.newPassword);

  // Same shape as changePassword: the password and the session revocation
  // succeed together. Claiming the code is the single-use gate. The hash above
  // was computed outside this transaction, so a password change in between is
  // caught only because changePassword uses up every unused code under this same
  // user lock: that makes the claim below fail instead of overwriting the change.
  await prisma.$transaction(async (tx) => {
    // Same lock order as issueCode (user row, then code rows), so a reset and a
    // resend for one account cannot deadlock.
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id}::uuid FOR NO KEY UPDATE`;

    const claimed = await tx.passwordResetCode.updateMany({
      where: { id: stored.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) throw invalidResetCodeError();

    const updated = await tx.user.updateMany({
      where: { id: user.id },
      data: { passwordHash },
    });
    if (updated.count !== 1) throw invalidResetCodeError();

    await tx.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });
}

// Checks a code without using it up: a correct code changes nothing, and
// reset-password checks it again. Only a wrong guess is counted.
async function checkCode(input: VerifyResetCodeInput, secret: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (!user) throw invalidResetCodeError();

  const matched = await prisma.$transaction(async (tx) => {
    const latest = await tx.passwordResetCode.findFirst({
      where: { userId: user.id, usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    if (!latest) return false;

    // Holds the row until commit, so the attempt check, comparison and increment
    // cannot be raced by another guess, a reset or a replacement code.
    await tx.$queryRaw`SELECT "id" FROM "PasswordResetCode" WHERE "id" = ${latest.id}::uuid FOR UPDATE`;

    // Read again: the row may have changed while this waited for the lock.
    const stored = await tx.passwordResetCode.findFirst({
      where: {
        id: latest.id,
        usedAt: null,
        expiresAt: { gt: new Date() },
        attempts: { lt: env.PASSWORD_RESET_MAX_ATTEMPTS },
      },
      select: { codeHash: true },
    });
    if (!stored) return false;

    if (hashesMatch(stored.codeHash, hashResetCode(secret, user.id, input.code))) return true;

    await tx.passwordResetCode.updateMany({
      where: { id: latest.id },
      data: { attempts: { increment: 1 } },
    });
    // Returned, not thrown: throwing here would roll the increment back.
    return false;
  });

  if (!matched) throw invalidResetCodeError();
}

// Pads success and expected failures to the response floor. Unexpected failures
// surface at once, stripped of anything that could quote query arguments.
async function runPadded(failureLabel: string, work: (secret: string) => Promise<void>): Promise<void> {
  const secret = requireSecret();
  const startedAt = Date.now();

  try {
    await work(secret);
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw new Error(`${failureLabel}: ${describeError(error)}`);
    }
    await padResponse(startedAt);
    throw error;
  }

  await padResponse(startedAt);
}

export async function verifyResetCode(input: VerifyResetCodeInput): Promise<void> {
  await runPadded('Password reset code verification failed', (secret) => checkCode(input, secret));
}

export async function resetPassword(input: ResetPasswordInput): Promise<void> {
  await runPadded('Password reset failed', (secret) => applyReset(input, secret));
}
