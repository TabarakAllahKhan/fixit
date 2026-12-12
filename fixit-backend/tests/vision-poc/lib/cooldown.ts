// Request budget, cooldown and lock. State is written before a request is sent,
// so a crash counts against the budget. Nothing here ever resets state.
import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { COOLDOWN_MS, LIVE_FIXTURES, MAX_REQUESTS, MIN_REMAINING_TOKENS } from './config.js';

const entrySchema = z.object({
  fixture: z.string(),
  startedAt: z.number(),
  completedAt: z.number().nullable(),
  status: z.enum(['STARTED', 'SUCCEEDED', 'FAILED']),
  remainingTokens: z.number().nullable(),
});
const stateSchema = z.object({ requests: z.array(entrySchema) }).strict();
export type State = z.infer<typeof stateSchema>;

export type Decision =
  | { action: 'SEND'; fixture: string; waitMs: number }
  | { action: 'REFUSE'; reason: string };

export function decideNext(state: State, now: number): Decision {
  const refuse = (reason: string): Decision => ({ action: 'REFUSE', reason });
  const sent = state.requests.length;
  if (sent >= MAX_REQUESTS) return refuse(`budget of ${MAX_REQUESTS} requests is used up`);
  const fixture: string = LIVE_FIXTURES[sent];
  const previous = state.requests.at(-1);
  if (!previous) return { action: 'SEND', fixture, waitMs: 0 };
  if (previous.status !== 'SUCCEEDED' || previous.completedAt === null) {
    return refuse(`previous request is ${previous.status}`);
  }
  if (state.requests.some((entry) => entry.fixture === fixture)) return refuse('fixture was already sent');
  if (previous.remainingTokens !== null && previous.remainingTokens < MIN_REMAINING_TOKENS) {
    return refuse(`only ${previous.remainingTokens} tokens remained (need ${MIN_REMAINING_TOKENS})`);
  }
  return { action: 'SEND', fixture, waitMs: Math.max(0, previous.completedAt + COOLDOWN_MS - now) };
}

const stateFile = (dir: string) => join(dir, 'state.json');

/** An unreadable or invalid state file throws: the budget is then unknown. */
export async function loadState(dir: string): Promise<State> {
  try {
    return stateSchema.parse(JSON.parse(await readFile(stateFile(dir), 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { requests: [] };
    throw error;
  }
}

export async function saveState(dir: string, state: State): Promise<void> {
  const temporary = `${stateFile(dir)}.tmp`;
  await writeFile(temporary, JSON.stringify(state, null, 2), 'utf8');
  await rename(temporary, stateFile(dir));
}

/** Runs `work` while holding an exclusive lock file. A stale lock is not removed. */
export async function withLock<T>(dir: string, work: () => Promise<T>): Promise<T> {
  await mkdir(dir, { recursive: true });
  const lock = join(dir, 'lock');
  const handle = await open(lock, 'wx').catch(() => {
    throw new Error(`Another run holds ${lock}. Remove it only if no run is active.`);
  });
  try {
    return await work();
  } finally {
    await handle.close();
    await rm(lock, { force: true });
  }
}
