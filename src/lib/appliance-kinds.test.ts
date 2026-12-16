import { describe, expect, it, vi } from 'vitest';
import { getChatStamps, readApplianceKinds, withApplianceKinds, type KindEntry } from '@/lib/appliance-kinds';
import type { Appliance, DiagnosisSession } from '@/types/home';

function appliance(id: string, applianceKind?: string | null): Appliance {
  const at = '2026-01-01T00:00:00Z';
  return { id, brand: 'Dawlance', modelNumber: null, nickname: null, createdAt: at, updatedAt: at, applianceKind };
}

function session(applianceId: string | null, updatedAt: string): DiagnosisSession {
  return { id: `${applianceId}-${updatedAt}`, applianceId, symptom: null, errorCode: null, status: 'OPEN', verdict: null, createdAt: updatedAt, updatedAt };
}

const stamps = getChatStamps([session('a', '2026-02-01'), session('a', '2026-03-01'), session('b', '2026-02-01'), session(null, '2026-04-01')]);

async function read(
  appliances: Appliance[],
  fetchOne: (id: string) => Promise<Appliance>,
  cache = new Map<string, KindEntry>(),
) {
  const found = new Map(cache);
  await readApplianceKinds(appliances, stamps, cache, fetchOne, (entries) => entries.forEach(([id, entry]) => found.set(id, entry)), () => false);
  return found;
}

describe('appliance kinds of the list', () => {
  it('stamps each appliance with its diagnosis count and newest activity', () => {
    expect([...stamps]).toEqual([['a', '2:2026-03-01'], ['b', '1:2026-02-01']]);
  });

  it('reads only appliances with diagnoses whose chats changed', async () => {
    const fetchOne = vi.fn(async (id: string) => appliance(id, 'fridge'));
    const cache = new Map([['b', { stamp: '1:2026-02-01', kind: 'ac' }]]);
    await read([appliance('a'), appliance('b'), appliance('c')], fetchOne, cache);
    expect(fetchOne.mock.calls).toEqual([['a']]);
  });

  it('adds the read kind, and leaves a failed read for the next reload', async () => {
    const list = [appliance('a'), appliance('b')];
    const found = await read(list, async (id) => {
      if (id === 'b') throw new Error('offline');
      return appliance(id, 'fridge');
    });
    expect(found.has('b')).toBe(false);
    expect(withApplianceKinds(list, stamps, found).map((item) => item.applianceKind)).toEqual(['fridge', undefined]);
  });

  it('drops the kind once an appliance has no diagnoses left', () => {
    const cache = new Map([['c', { stamp: '1:2026-02-01', kind: 'washer' }]]);
    expect(withApplianceKinds([appliance('c')], stamps, cache)[0].applianceKind).toBeUndefined();
  });
});
