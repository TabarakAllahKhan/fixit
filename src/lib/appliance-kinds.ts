/**
 * The list response has no `applianceKind`; only `GET /appliances/:id` does.
 * These helpers read it per appliance so the list draws the same picture as
 * Appliance details. Display only; a failed read keeps the local guess.
 */
import type { Appliance, DiagnosisSession } from '@/types/home';

/** Parallel reads, kept low so a long list does not flood the backend. */
const PARALLEL_READS = 4;

export interface KindEntry {
  /** The chats the kind was read from; a change means it must be read again. */
  stamp: string;
  kind: string | null;
}

export type KindCache = ReadonlyMap<string, KindEntry>;

/** Per appliance with diagnoses: how many there are and the newest activity. */
export function getChatStamps(sessions: readonly DiagnosisSession[]): Map<string, string> {
  const summary = new Map<string, { count: number; latest: string }>();
  for (const session of sessions) {
    if (!session.applianceId) continue;
    const entry = summary.get(session.applianceId) ?? { count: 0, latest: '' };
    entry.count += 1;
    if (session.updatedAt > entry.latest) entry.latest = session.updatedAt;
    summary.set(session.applianceId, entry);
  }
  return new Map([...summary].map(([id, { count, latest }]) => [id, `${count}:${latest}`]));
}

/**
 * Reads the kind of every listed appliance whose chats changed since `cache`.
 * Appliances without diagnoses are skipped: the backend has nothing to read.
 */
export async function readApplianceKinds(
  appliances: readonly Appliance[],
  stamps: ReadonlyMap<string, string>,
  cache: KindCache,
  read: (id: string) => Promise<Appliance>,
  onBatch: (entries: [string, KindEntry][]) => void,
  isCancelled: () => boolean,
): Promise<void> {
  const pending = appliances.flatMap(({ id }) => {
    const stamp = stamps.get(id);
    return stamp && cache.get(id)?.stamp !== stamp ? [{ id, stamp }] : [];
  });

  for (let start = 0; start < pending.length && !isCancelled(); start += PARALLEL_READS) {
    const results = await Promise.allSettled(
      pending.slice(start, start + PARALLEL_READS).map(async ({ id, stamp }): Promise<[string, KindEntry]> => {
        const appliance = await read(id);
        return [id, { stamp, kind: appliance.applianceKind ?? null }];
      }),
    );
    // A failed read is not cached, so the next reload tries it again.
    onBatch(results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : [])));
  }
}

/** The list with the kinds read so far; other appliances are returned as they are. */
export function withApplianceKinds(
  appliances: readonly Appliance[],
  stamps: ReadonlyMap<string, string>,
  cache: KindCache,
): Appliance[] {
  return appliances.map((appliance) => {
    const kind = stamps.has(appliance.id) ? cache.get(appliance.id)?.kind : null;
    return kind ? { ...appliance, applianceKind: kind } : appliance;
  });
}
