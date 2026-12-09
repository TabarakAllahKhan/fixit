// Shared helpers for PostgreSQL concurrency tests (run only by `npm run test:db`
// against fixit-test). They force one interleaving at a time: a real transaction
// is paused part-way, and PostgreSQL is asked whether the other request is
// waiting on a lock. Extracted from password-reset-concurrency so the auth
// concurrency tests can use the same mechanism. Two things are new here: the
// `rawQueryResult` option of interceptNextTransaction, and the fail-fast
// `reachPause` / `watching` helpers. The rest is behaviourally unchanged.
import { setTimeout as delay } from 'node:timers/promises';
import { PrismaPg } from '@prisma/adapter-pg';
import { vi } from 'vitest';
import { prisma } from '../../src/config/prisma.js';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { disconnectTestPrisma } from './helpers.js';

// A second client holds locks and watches pg_stat_activity, so doing that never
// takes a connection from the application's pool. DATABASE_URL has already
// passed the fixit-test guard in setup-db-env.ts.
export const observer = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL!, max: 3 }),
});

export async function assertTestDatabaseSentinel(): Promise<void> {
  const [sentinel] = await observer.$queryRaw<Array<{ count: number }>>`
    SELECT count(*)::int AS count FROM "_fixit_test_sentinel" WHERE marker = 'fixit-test-phase4a'
  `;
  if (sentinel?.count !== 1) throw new Error('Refusing to write: fixit-test sentinel not found');
}

export async function disconnectObserver(): Promise<void> {
  await disconnectTestPrisma(observer);
}

// --- gates and tracked requests -------------------------------------------------

let gates: Array<() => void> = [];
let started: Array<Promise<unknown>> = [];

// Remembers a request so afterEach can wait for it even when a test fails early.
export function track<T>(promise: Promise<T>): Promise<T> {
  started.push(promise);
  return promise;
}

// A failed assertion must not leave a transaction paused.
export async function releaseAllGatesAndSettle(): Promise<void> {
  for (const release of gates.splice(0)) release();
  await Promise.allSettled(started.splice(0));
}

export function gate() {
  let release!: () => void;
  let arrive!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  const reached = new Promise<void>((resolve) => (arrive = resolve));
  gates.push(release);
  return { reached, released, arrive, release };
}

// --- reading HTTP results --------------------------------------------------------

export function outcomeOf(reply: { status: number; body: unknown }): string {
  return reply.status === 200
    ? '200'
    : `${reply.status} ${(reply.body as { error?: { code?: string } }).error?.code}`;
}

// --- interleaving ---------------------------------------------------------------

type TransactionCallback = (tx: object) => Promise<unknown>;

export type InterceptOptions = {
  // Pause before this statement of the transaction, named like 'user.updateMany'.
  pauseBefore?: string;
  // Skip the transaction's raw lock statement (returns no rows).
  skipRawQueries?: boolean;
  // Replace the result of the transaction's raw statements WITHOUT running them,
  // i.e. no lock and a chosen (stale) read. Used by control tests to reproduce
  // what the code did before its lock existed.
  rawQueryResult?: unknown;
};

// Runs the next interactive transaction for real, optionally pausing before one
// of its statements, or skipping its raw lock statement. Records what PostgreSQL
// rejects inside it.
export function interceptNextTransaction(options: InterceptOptions) {
  const held = gate();
  const errors: string[] = [];
  const realTransaction = prisma.$transaction.bind(prisma) as (
    callback: TransactionCallback,
  ) => Promise<unknown>;

  const wrap = (name: string, call: (...args: unknown[]) => unknown) => async (...args: unknown[]) => {
    if (name === '$queryRaw' && 'rawQueryResult' in options) return options.rawQueryResult;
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

  vi.spyOn(prisma, '$transaction').mockImplementationOnce(((callback: TransactionCallback) =>
    realTransaction((tx) => callback(proxy(tx, '')))) as never);

  return { reached: held.reached, release: held.release, errors };
}

// Pauses the next transaction immediately after its raw lock statement returns,
// so it is holding the lock while the test starts the competing request.
export function pauseAfterLock() {
  const held = gate();
  const realTransaction = prisma.$transaction.bind(prisma) as (
    callback: TransactionCallback,
  ) => Promise<unknown>;

  vi.spyOn(prisma, '$transaction').mockImplementationOnce(((callback: TransactionCallback) =>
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

type Watched = Promise<{ status: number; body: unknown }>;

// Rejects as soon as `request` settles; stays pending while it is still running.
function failWhenSettled(request: Watched, before: string): Promise<never> {
  return request.then(
    (reply) => {
      throw new Error(`request already finished (${outcomeOf(reply)}) before ${before}`);
    },
    (error: unknown) => {
      throw new Error(`request failed (${String(error)}) before ${before}`);
    },
  );
}

// Waits for a paused transaction or request to reach its pause point. If the
// request that should be paused finishes first (an unexpected 4xx/5xx, say), the
// test fails at once instead of waiting for the 30 s test timeout.
export async function reachPause(held: { reached: Promise<void> }, request: Watched): Promise<void> {
  await Promise.race([held.reached, failWhenSettled(request, 'reaching its pause point')]);
}

// Asks PostgreSQL which statements are waiting on a lock, until `count` match.
// Pass the request that is expected to be waiting as `watching`: if it finishes
// before any waiter shows up, the test fails at once.
export async function waitForLockWaiters(fragments: string[], count = 1, watching?: Watched): Promise<void> {
  let finished: string | undefined;
  watching?.then(
    (reply) => (finished = `finished (${outcomeOf(reply)})`),
    (error: unknown) => (finished = `failed (${String(error)})`),
  );

  const deadline = Date.now() + 4_000;
  for (;;) {
    if (finished) throw new Error(`the request expected to wait on a lock ${finished} without waiting`);
    const rows = await observer.$queryRaw<Array<{ query: string }>>`
      SELECT query FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'
    `;
    const matching = rows.filter((row) => fragments.every((fragment) => row.query.includes(fragment)));
    if (matching.length >= count) return;
    if (Date.now() > deadline) {
      throw new Error(`no ${count} statement(s) waiting on a lock matching ${JSON.stringify(fragments)}`);
    }
    await delay(50);
  }
}
