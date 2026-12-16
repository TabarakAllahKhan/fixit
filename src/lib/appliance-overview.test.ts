import { describe, expect, it } from 'vitest';
import {
  buildApplianceOverviews,
  filterApplianceOverviews,
  getApplianceStatusLabel,
} from '@/lib/appliance-overview';
import type { Appliance, DiagnosisSession } from '@/types/home';

function appliance(id: string, createdAt: string, brand = 'Samsung'): Appliance {
  return { id, brand, modelNumber: null, nickname: null, createdAt, updatedAt: createdAt };
}

function session(
  id: string,
  applianceId: string | null,
  updatedAt: string,
  patch: Partial<DiagnosisSession> = {},
): DiagnosisSession {
  return {
    id,
    applianceId,
    symptom: null,
    errorCode: null,
    status: 'OPEN',
    verdict: null,
    createdAt: updatedAt,
    updatedAt,
    ...patch,
  };
}

const appliances = [
  appliance('a', '2026-01-01T00:00:00Z'),
  appliance('b', '2026-02-01T00:00:00Z'),
  appliance('c', '2026-03-01T00:00:00Z'),
];

describe('buildApplianceOverviews', () => {
  it('takes status, count and date from the newest session of that appliance only', () => {
    const items = buildApplianceOverviews(appliances, [
      session('1', 'a', '2026-04-01T00:00:00Z', { verdict: 'TECHNICIAN_REQUIRED' }),
      session('2', 'a', '2026-05-01T00:00:00Z'),
      session('3', null, '2026-06-01T00:00:00Z'),
      session('4', 'gone', '2026-06-01T00:00:00Z'),
    ]);
    expect(items.find((item) => item.appliance.id === 'a')).toMatchObject({
      status: 'progress',
      total: 2,
      lastActivity: '2026-05-01T00:00:00Z',
    });
    expect(items.find((item) => item.appliance.id === 'b')).toMatchObject({ status: 'none', total: 0 });
  });

  it('orders by last activity, falling back to the saved date', () => {
    const items = buildApplianceOverviews(appliances, [session('1', 'a', '2026-04-01T00:00:00Z')]);
    expect(items.map((item) => item.appliance.id)).toEqual(['a', 'c', 'b']);
  });

  it('reads a completed FIXED session as Fixed, and other completed ones as Completed', () => {
    const items = buildApplianceOverviews(appliances, [
      session('1', 'a', '2026-04-01T00:00:00Z', { status: 'COMPLETED', verdict: 'FIXED' }),
      session('2', 'b', '2026-04-01T00:00:00Z', { status: 'COMPLETED' }),
    ]);
    const statuses = Object.fromEntries(items.map((item) => [item.appliance.id, item.status]));
    expect(statuses).toEqual({ a: 'fixed', b: 'completed', c: 'none' });
    expect(getApplianceStatusLabel(statuses.c)).toBe('No diagnoses');
  });

  it('guesses the picture from the issue text when the words give nothing', () => {
    const [item] = buildApplianceOverviews(
      [appliances[0]],
      [session('1', 'a', '2026-04-01T00:00:00Z', { symptom: 'The kettle will not boil' })],
    );
    expect(item.kind).toBe('kettle');
  });

  it('still lists every appliance when the diagnoses are unknown', () => {
    expect(buildApplianceOverviews(appliances, null)).toHaveLength(3);
  });
});

describe('filterApplianceOverviews', () => {
  const items = buildApplianceOverviews(appliances, [
    session('1', 'a', '2026-04-01T00:00:00Z'),
    session('2', 'b', '2026-04-01T00:00:00Z', { verdict: 'TECHNICIAN_REQUIRED' }),
    session('3', 'c', '2026-04-01T00:00:00Z', { status: 'COMPLETED', verdict: 'FIXED' }),
  ]);
  const ids = (filter: Parameters<typeof filterApplianceOverviews>[1]) =>
    filterApplianceOverviews(items, filter).map((item) => item.appliance.id);

  it('keeps everything for All and one status for the others', () => {
    expect(ids('all')).toHaveLength(3);
    expect(ids('progress')).toEqual(['a']);
    expect(ids('technician')).toEqual(['b']);
    expect(ids('fixed')).toEqual(['c']);
  });
});
