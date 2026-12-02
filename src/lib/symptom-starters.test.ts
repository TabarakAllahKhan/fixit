import { describe, expect, it } from 'vitest';
import { DIAGNOSIS_LIMITS } from '@/lib/diagnosis-validation';
import { SYMPTOM_STARTERS, SYMPTOM_STARTER_KEYS, getSymptomStarterText } from '@/lib/symptom-starters';

describe('symptom starters', () => {
  it('offers the four approved universal issues', () => {
    expect(SYMPTOM_STARTER_KEYS).toEqual(['no-power', 'error-code', 'noise', 'temperature']);
  });

  it('keeps every starter within the symptom limit and free of control characters', () => {
    for (const key of SYMPTOM_STARTER_KEYS) {
      const { text } = SYMPTOM_STARTERS[key];
      expect(text.length).toBeGreaterThan(0);
      expect(text.length).toBeLessThanOrEqual(DIAGNOSIS_LIMITS.symptom);
      expect(text).not.toMatch(/[\u0000-\u001F\u007F-\u009F]/);
    }
  });

  it('resolves a known key to its text', () => {
    expect(getSymptomStarterText('noise')).toBe('It is making a strange noise.');
  });

  it('ignores unknown, inherited or non-string keys', () => {
    expect(getSymptomStarterText('toString')).toBeNull();
    expect(getSymptomStarterText('<script>')).toBeNull();
    expect(getSymptomStarterText(undefined)).toBeNull();
    expect(getSymptomStarterText(['noise'])).toBeNull();
  });
});
