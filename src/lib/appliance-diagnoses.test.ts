import { describe, expect, it } from 'vitest';
import {
  appendSessionPage,
  applyTurnProgress,
  formatDeleteWarning,
  formatDiagnosisCount,
  getApplianceSessionCardText,
  getSessionState,
  hasMoreSessions,
  isTechnicianRequired,
  SESSION_STATE_LABEL,
  shouldShowViewAll,
} from '@/lib/appliance-diagnoses';
import { normalizeCreateDiagnosis, validateCreateDiagnosisForAppliance } from '@/lib/diagnosis-validation';
import { parseApplianceIdParam, parseIntakeParams } from '@/lib/sticker-scan';
import type { DiagnosisSession } from '@/types/home';

const applianceId = '00000000-0000-4000-8000-0000000000b1';

function session(overrides: Partial<DiagnosisSession> = {}): DiagnosisSession {
  return {
    id: 's1',
    applianceId,
    symptom: "Won't drain",
    errorCode: null,
    status: 'OPEN',
    verdict: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    ...overrides,
  };
}

describe('getSessionState (status label priority)', () => {
  it('COMPLETED wins over any verdict', () => {
    expect(getSessionState({ status: 'COMPLETED', verdict: 'FIXED' })).toBe('completed');
    expect(getSessionState({ status: 'COMPLETED', verdict: 'TECHNICIAN_REQUIRED' })).toBe('completed');
    expect(getSessionState({ status: 'COMPLETED', verdict: null })).toBe('completed');
  });

  it('maps OPEN plus a verdict to the approved labels', () => {
    expect(SESSION_STATE_LABEL[getSessionState({ status: 'OPEN', verdict: 'TECHNICIAN_REQUIRED' })]).toBe(
      'Technician Required',
    );
    expect(SESSION_STATE_LABEL[getSessionState({ status: 'OPEN', verdict: 'NEEDS_PART' })]).toBe('Part Needed');
    expect(SESSION_STATE_LABEL[getSessionState({ status: 'OPEN', verdict: 'FIXED' })]).toBe('Fixed');
    expect(SESSION_STATE_LABEL[getSessionState({ status: 'OPEN', verdict: 'UNRESOLVED' })]).toBe('Unresolved');
  });

  it('OPEN with no verdict is In Progress', () => {
    expect(SESSION_STATE_LABEL[getSessionState({ status: 'OPEN', verdict: null })]).toBe('In Progress');
  });

  it('keeps an abandoned session distinct from live work', () => {
    expect(getSessionState({ status: 'ABANDONED', verdict: null })).toBe('abandoned');
  });
});

describe('isTechnicianRequired', () => {
  it('is true only for an OPEN session with that verdict', () => {
    expect(isTechnicianRequired(session({ verdict: 'TECHNICIAN_REQUIRED' }))).toBe(true);
    expect(isTechnicianRequired(session({ verdict: 'NEEDS_PART' }))).toBe(false);
    expect(isTechnicianRequired(session({ status: 'COMPLETED', verdict: 'TECHNICIAN_REQUIRED' }))).toBe(false);
    expect(isTechnicianRequired(null)).toBe(false);
  });
});

describe('applyTurnProgress', () => {
  it('mirrors the backend verdict and status onto the session', () => {
    const next = applyTurnProgress(session(), { status: 'OPEN', verdict: 'TECHNICIAN_REQUIRED' });
    expect(next).toMatchObject({ status: 'OPEN', verdict: 'TECHNICIAN_REQUIRED' });
    expect(isTechnicianRequired(next)).toBe(true);
  });

  it('never clears a verdict that is already set when a turn reports none', () => {
    const hazard = session({ verdict: 'TECHNICIAN_REQUIRED' });
    expect(applyTurnProgress(hazard, { status: 'OPEN', verdict: null }).verdict).toBe('TECHNICIAN_REQUIRED');
  });

  it('does not mutate the session and keeps its other fields', () => {
    const original = session();
    const next = applyTurnProgress(original, { status: 'COMPLETED', verdict: 'FIXED' });
    expect(original.verdict).toBeNull();
    expect(next).toMatchObject({ id: 's1', symptom: "Won't drain", status: 'COMPLETED', verdict: 'FIXED' });
  });
});

describe('getApplianceSessionCardText', () => {
  it('uses the symptom as title and the error code as meta', () => {
    const text = getApplianceSessionCardText(session({ errorCode: 'E4' }));
    expect(text).toMatchObject({ title: "Won't drain", meta: 'Error E4', label: 'In Progress' });
  });

  it('falls back to the error code, then a plain title, without inventing text', () => {
    expect(getApplianceSessionCardText(session({ symptom: '  ', errorCode: 'E4' }))).toMatchObject({
      title: 'Error E4',
      meta: '',
    });
    expect(getApplianceSessionCardText(session({ symptom: null, errorCode: null })).title).toBe('Diagnosis');
  });

  it('collapses whitespace in a multi-line symptom', () => {
    expect(getApplianceSessionCardText(session({ symptom: 'Loud\n  banging' })).title).toBe('Loud banging');
  });

  it('shows the last-activity (updatedAt) date', () => {
    const a = getApplianceSessionCardText(session({ createdAt: '2026-01-02T12:00:00.000Z', updatedAt: '2026-06-15T12:00:00.000Z' }));
    const b = getApplianceSessionCardText(session({ createdAt: '2026-06-15T12:00:00.000Z', updatedAt: '2026-06-15T12:00:00.000Z' }));
    expect(a.date).toBe(b.date);
  });
});

describe('appendSessionPage', () => {
  it('appends new sessions in order', () => {
    const merged = appendSessionPage([session({ id: 'a' }), session({ id: 'b' })], [session({ id: 'c' })]);
    expect(merged.map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });

  it('drops a session that shifted onto the next page, keeping the first copy', () => {
    const first = session({ id: 'b', symptom: 'first copy' });
    const merged = appendSessionPage([session({ id: 'a' }), first], [session({ id: 'b', symptom: 'dup' }), session({ id: 'c' })]);
    expect(merged.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(merged[1].symptom).toBe('first copy');
  });

  it('does not mutate its inputs', () => {
    const current = [session({ id: 'a' })];
    appendSessionPage(current, [session({ id: 'b' })]);
    expect(current).toHaveLength(1);
  });
});

describe('paging helpers', () => {
  it('has more only while page < totalPages', () => {
    expect(hasMoreSessions({ page: 1, totalPages: 3 })).toBe(true);
    expect(hasMoreSessions({ page: 3, totalPages: 3 })).toBe(false);
    expect(hasMoreSessions({ page: 1, totalPages: 0 })).toBe(false);
  });

  it('shows View all only when the total exceeds what is shown', () => {
    expect(shouldShowViewAll(7, 5)).toBe(true);
    expect(shouldShowViewAll(5, 5)).toBe(false);
    expect(shouldShowViewAll(0, 0)).toBe(false);
  });

  it('pluralises the diagnosis count', () => {
    expect(formatDiagnosisCount(1)).toBe('1 diagnosis');
    expect(formatDiagnosisCount(0)).toBe('0 diagnoses');
    expect(formatDiagnosisCount(7)).toBe('7 diagnoses');
  });

  it('words the delete warning for 0, 1 and many', () => {
    expect(formatDeleteWarning(0)).toBe('Deletes this appliance.');
    expect(formatDeleteWarning(1)).toBe('Deletes this appliance and its 1 diagnosis.');
    expect(formatDeleteWarning(7)).toBe('Deletes this appliance and all 7 of its diagnoses.');
  });
});

describe('saved-appliance intake contract', () => {
  it('sends only applianceId, errorCode and symptom (never brand or model)', () => {
    const body = normalizeCreateDiagnosis({ applianceId, errorCode: '  E4 ', symptom: '  leaks  ' });
    expect(body).toEqual({ applianceId, errorCode: 'E4', symptom: 'leaks' });
    expect(body).not.toHaveProperty('brand');
    expect(body).not.toHaveProperty('modelNumber');
  });

  it('turns a blank error code into null', () => {
    expect(normalizeCreateDiagnosis({ applianceId, errorCode: '  ', symptom: 'x' })).toMatchObject({ errorCode: null });
  });

  it('keeps the inline body unchanged', () => {
    expect(normalizeCreateDiagnosis({ brand: ' LG ', modelNumber: ' ', errorCode: '', symptom: ' s ' })).toEqual({
      brand: 'LG',
      modelNumber: null,
      errorCode: null,
      symptom: 's',
    });
  });

  it('requires a symptom but not an error code', () => {
    expect(validateCreateDiagnosisForAppliance({ errorCode: '', symptom: '   ' }).symptom).toBeTruthy();
    expect(validateCreateDiagnosisForAppliance({ errorCode: '', symptom: 'leaks' })).toEqual({});
    expect(validateCreateDiagnosisForAppliance({ errorCode: 'x'.repeat(65), symptom: 'leaks' }).errorCode).toBeTruthy();
  });
});

describe('parseIntakeParams with applianceId', () => {
  it('accepts a UUID and ignores sticker data in saved mode', () => {
    const values = parseIntakeParams({ applianceId, source: 'sticker', brand: 'LG', brandSuggestions: 'A|B' });
    expect(values.applianceId).toBe(applianceId);
    expect(values.fromSticker).toBeUndefined();
    expect(values.brandSuggestions).toBeUndefined();
  });

  it('drops a malformed id so the inline flow is unchanged', () => {
    expect(parseApplianceIdParam('not-a-uuid')).toBeNull();
    expect(parseApplianceIdParam(undefined)).toBeNull();
    expect(parseIntakeParams({ applianceId: 'nope' }).applianceId).toBeUndefined();
  });

  it('takes the first value of a repeated param', () => {
    expect(parseApplianceIdParam([applianceId, 'x'])).toBe(applianceId);
  });
});
