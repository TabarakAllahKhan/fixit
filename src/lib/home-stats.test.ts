import { describe, expect, it } from 'vitest';
import { getGreetingLine, getHomeStats, getTimelineSteps } from '@/lib/home-stats';
import type { DiagnosisSummary } from '@/types/home';

function session(id: string, verdict: DiagnosisSummary['verdict'] = null): DiagnosisSummary {
  return {
    id,
    applianceId: null,
    applianceName: null,
    symptom: null,
    errorCode: null,
    status: 'COMPLETED',
    verdict,
    createdAt: '2026-12-01T09:00:00Z',
    updatedAt: '2026-12-01T09:00:00Z',
  };
}

describe('getGreetingLine', () => {
  it('uses the hour and capitalises the username', () => {
    expect(getGreetingLine(new Date(2026, 11, 15, 8), 'sara')).toBe('Good morning, Sara');
    expect(getGreetingLine(new Date(2026, 11, 15, 14), 'Sara')).toBe('Good afternoon, Sara');
    expect(getGreetingLine(new Date(2026, 11, 15, 21), ' sara ')).toBe('Good evening, Sara');
  });

  it('drops the name when there is none', () => {
    expect(getGreetingLine(new Date(2026, 11, 15, 21), null)).toBe('Good evening');
    expect(getGreetingLine(new Date(2026, 11, 15, 21), '  ')).toBe('Good evening');
  });
});

describe('getHomeStats', () => {
  it('counts the backend verdicts and the fixed share', () => {
    const items = [
      session('a', 'FIXED'),
      session('b', 'FIXED'),
      session('c', 'TECHNICIAN_REQUIRED'),
      session('d', 'NEEDS_PART'),
    ];
    expect(getHomeStats(items, 12)).toEqual({ total: 12, fixed: 2, technician: 1, fixedShare: 0.5 });
  });

  it('has an empty ring with no sessions', () => {
    expect(getHomeStats([], 0)).toEqual({ total: 0, fixed: 0, technician: 0, fixedShare: 0 });
  });
});

describe('getTimelineSteps', () => {
  it('marks intake and safety done and the chat as the current step', () => {
    const steps = getTimelineSteps({ verdict: null });
    expect(steps.map((step) => step.state)).toEqual(['done', 'done', 'now', 'todo']);
    expect(steps[2].note).toBeTruthy();
  });

  it('does not claim the safety check passed when a technician is advised', () => {
    const steps = getTimelineSteps({ verdict: 'TECHNICIAN_REQUIRED' });
    expect(steps.map((step) => step.state)).toEqual(['done', 'now', 'todo', 'todo']);
    expect(steps[1].label).not.toMatch(/passed/i);
  });
});
