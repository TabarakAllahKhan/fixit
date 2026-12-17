import { describe, expect, it } from 'vitest';
import { DIAGNOSIS_LIMITS } from '@/lib/diagnosis-validation';
import {
  SYMPTOM_STARTERS,
  SYMPTOM_STARTER_KEYS,
  getSelectedStarter,
  getSymptomStarterText,
  toggleStarter,
} from '@/lib/symptom-starters';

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

describe('common issue tiles', () => {
  const max = DIAGNOSIS_LIMITS.symptom;
  const noise = SYMPTOM_STARTERS.noise.text;
  const power = SYMPTOM_STARTERS['no-power'].text;

  it('types the starter into an empty description and selects its tile', () => {
    expect(toggleStarter('', 'noise', max)).toBe(noise);
    expect(getSelectedStarter(noise)).toBe('noise');
    expect(getSelectedStarter('')).toBeNull();
  });

  it('adds the starter in front of typed words without replacing them', () => {
    expect(toggleStarter('It rattles.', 'noise', max)).toBe(`${noise} It rattles.`);
  });

  it('keeps one starter at a time', () => {
    expect(toggleStarter(`${noise} It rattles.`, 'no-power', max)).toBe(`${power} It rattles.`);
  });

  it('removes the starter when the selected tile is tapped again', () => {
    expect(toggleStarter(`${noise} It rattles.`, 'noise', max)).toBe('It rattles.');
    expect(toggleStarter(noise, 'noise', max)).toBe('');
  });

  it('keeps an edited starter as the user’s own text', () => {
    const edited = 'It is making a loud noise.';
    expect(getSelectedStarter(edited)).toBeNull();
    expect(toggleStarter(edited, 'noise', max)).toBe(`${noise} ${edited}`);
  });

  it('leaves a full description unchanged', () => {
    const full = 'x'.repeat(max);
    expect(toggleStarter(full, 'noise', max)).toBe(full);
  });
});
