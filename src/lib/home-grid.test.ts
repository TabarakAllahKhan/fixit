import { describe, expect, it } from 'vitest';
import { chunkIntoRows, getGridColumnCount } from '@/lib/home-grid';
import { getDiagnosisCardText } from '@/lib/home-presentation';
import type { DiagnosisSummary } from '@/types/home';

describe('getGridColumnCount', () => {
  it('uses two columns on normal phone widths', () => {
    for (const width of [360, 375, 393, 412, 430]) expect(getGridColumnCount(width)).toBe(2);
  });

  it('falls back to one column only on very narrow screens', () => {
    expect(getGridColumnCount(300)).toBe(1);
  });

  it('keeps two columns before the window has been measured', () => {
    expect(getGridColumnCount(0)).toBe(2);
  });
});

describe('chunkIntoRows', () => {
  it('lays out multiple items as two-column rows', () => {
    expect(chunkIntoRows(['a', 'b', 'c', 'd'], 2)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });

  it('pads an odd last row so the lone card keeps the column width', () => {
    expect(chunkIntoRows(['a', 'b', 'c'], 2)).toEqual([
      ['a', 'b'],
      ['c', null],
    ]);
  });

  it('renders no rows for an empty list (the section shows its empty state)', () => {
    expect(chunkIntoRows([], 2)).toEqual([]);
  });

  it('supports a single column', () => {
    expect(chunkIntoRows(['a', 'b'], 1)).toEqual([['a'], ['b']]);
  });
});

function summary(overrides: Partial<DiagnosisSummary> = {}): DiagnosisSummary {
  return {
    id: 'd1',
    applianceId: null,
    applianceName: null,
    symptom: null,
    errorCode: null,
    status: 'OPEN',
    verdict: null,
    createdAt: '2026-11-02T10:00:00Z',
    updatedAt: '2026-11-02T10:00:00Z',
    ...overrides,
  };
}

describe('getDiagnosisCardText', () => {
  it('uses the problem summary as the title with code, appliance and verdict as meta', () => {
    const text = getDiagnosisCardText(
      summary({
        symptom: '  Fridge   not cooling\nat all ',
        errorCode: 'E5',
        applianceName: 'Samsung',
        status: 'COMPLETED',
        verdict: 'NEEDS_PART',
      }),
    );
    expect(text.title).toBe('Fridge not cooling at all');
    expect(text.meta).toBe('Error E5 · Samsung · Part needed');
    expect(text.status).toBe('COMPLETED');
    expect(text.date).not.toBe('');
  });

  it('falls back to the error code, then a generic title, without inventing details', () => {
    expect(getDiagnosisCardText(summary({ errorCode: 'F21' }))).toMatchObject({ title: 'Error F21', meta: '' });
    expect(getDiagnosisCardText(summary())).toMatchObject({ title: 'Diagnosis', meta: '', status: 'IN PROGRESS' });
  });

  it('describes a diagnosis that has no appliance name', () => {
    const text = getDiagnosisCardText(summary({ symptom: 'Kettle cuts out', applianceId: null, applianceName: null }));
    expect(text).toMatchObject({ title: 'Kettle cuts out', meta: '' });
  });
});
