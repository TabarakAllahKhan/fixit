import { describe, expect, it } from 'vitest';
import {
  buildDiagnosisOverview,
  formatCardDate,
  getOutcome,
  searchDiagnoses,
} from '@/lib/diagnosis-overview';
import type { Appliance, DiagnosisSummary } from '@/types/home';

const appliance = (id: string, brand: string, extra: Partial<Appliance> = {}): Appliance => ({
  id,
  brand,
  modelNumber: null,
  nickname: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...extra,
});

const session = (id: string, applianceId: string, day: number, extra: Partial<DiagnosisSummary> = {}): DiagnosisSummary => ({
  id,
  applianceId,
  applianceName: null,
  symptom: 'Drum won’t spin in the washer',
  errorCode: null,
  status: 'OPEN',
  verdict: null,
  createdAt: `2026-11-0${day}T10:00:00Z`,
  updatedAt: `2026-11-0${day}T10:00:00Z`,
  ...extra,
});

const appliances = [appliance('w', 'Samsung', { modelNumber: 'WW90' }), appliance('d', 'Bosch')];
const sessions = [
  session('old', 'w', 1, { status: 'COMPLETED', verdict: 'FIXED' }),
  session('other', 'd', 2, { symptom: 'Dishwasher not draining', errorCode: 'E24' }),
  session('live', 'w', 4),
  session('tech', 'w', 3, { verdict: 'TECHNICIAN_REQUIRED' }),
];

describe('buildDiagnosisOverview', () => {
  it('spotlights the most recently active appliance', () => {
    const { spotlight } = buildDiagnosisOverview(sessions, appliances);
    expect(spotlight).toMatchObject({ title: 'Samsung washer', modelNumber: 'WW90', total: 3, fixed: 1 });
  });

  it('lists every appliance’s diagnoses, in progress apart from past', () => {
    const { inProgress, past } = buildDiagnosisOverview(sessions, appliances);
    expect(inProgress.map((entry) => entry.session.id)).toEqual(['live', 'other']);
    expect(past.map((entry) => entry.session.id)).toEqual(['tech', 'old']);
  });

  it('still lists sessions when the appliances did not load', () => {
    const { spotlight } = buildDiagnosisOverview(sessions, []);
    expect(spotlight).toMatchObject({ title: 'Appliance', modelNumber: null, kind: 'plug', total: 3 });
  });

  it('has no spotlight without diagnoses', () => {
    expect(buildDiagnosisOverview([], appliances)).toEqual({ spotlight: null, inProgress: [], past: [] });
  });
});

describe('outcomes and search', () => {
  const overview = buildDiagnosisOverview(sessions, appliances);
  const all = [...overview.inProgress, ...overview.past];

  it('reads a FIXED verdict as fixed unless abandoned', () => {
    expect(getOutcome({ status: 'COMPLETED', verdict: 'FIXED' })).toBe('fixed');
    expect(getOutcome({ status: 'ABANDONED', verdict: 'FIXED' })).toBe('abandoned');
  });

  it('matches problem, appliance, code and outcome', () => {
    expect(searchDiagnoses(all, 'bosch e24').map((entry) => entry.session.id)).toEqual(['other']);
    expect(searchDiagnoses(all, 'technician').map((entry) => entry.session.id)).toEqual(['tech']);
    expect(searchDiagnoses(all, '  ')).toHaveLength(4);
  });
});

describe('formatCardDate', () => {
  it('shows the time only for today', () => {
    const now = new Date(2026, 10, 14, 15, 0);
    expect(formatCardDate(new Date(2026, 10, 14, 10, 2).toISOString(), now)).toBe('Today · 10:02');
    expect(formatCardDate(new Date(2026, 10, 3, 10, 2).toISOString(), now)).not.toContain('Today');
    expect(formatCardDate('nonsense', now)).toBe('');
  });
});
