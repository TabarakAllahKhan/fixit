import { describe, expect, it } from 'vitest';
import { selectPastDiagnoses } from '@/lib/past-diagnoses';
import type { DiagnosisSummary } from '@/types/home';

function session(id: string, createdAt: string, status: DiagnosisSummary['status'] = 'COMPLETED'): DiagnosisSummary {
  return {
    id,
    applianceId: null,
    applianceName: null,
    symptom: null,
    errorCode: null,
    status,
    verdict: null,
    createdAt,
    updatedAt: createdAt,
  };
}

describe('selectPastDiagnoses', () => {
  const items = [
    session('open', '2026-12-02T09:00:00Z', 'OPEN'),
    session('older', '2026-11-27T09:00:00Z'),
    session('newer', '2026-11-29T09:00:00Z'),
    session('oldest', '2026-11-20T09:00:00Z'),
  ];

  it('never repeats the active session', () => {
    const past = selectPastDiagnoses(items, 'open');
    expect(past.map((item) => item.id)).not.toContain('open');
  });

  it('returns the two newest previous sessions, newest first', () => {
    expect(selectPastDiagnoses(items, 'open').map((item) => item.id)).toEqual(['newer', 'older']);
  });

  it('keeps everything when there is no active session, and does not mutate the input', () => {
    const copy = [...items];
    expect(selectPastDiagnoses(items, null).map((item) => item.id)).toEqual(['open', 'newer']);
    expect(items).toEqual(copy);
  });

  it('returns an empty list when only the active session exists', () => {
    expect(selectPastDiagnoses([items[0]], 'open')).toEqual([]);
  });
});
