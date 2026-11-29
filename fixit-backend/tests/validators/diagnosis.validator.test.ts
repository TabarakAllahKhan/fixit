import { describe, expect, it } from 'vitest';
import { createSessionSchema } from '../../src/validators/diagnosis.validator.js';

const applianceId = '00000000-0000-7000-8000-000000000001';

function parseSymptom(symptom: string) {
  return createSessionSchema.safeParse({ applianceId, symptom });
}

describe('createSessionSchema symptom', () => {
  it.each([
    ['LF line breaks', 'Not draining\nWater stays in the drum'],
    ['CRLF line breaks', 'Not draining\r\nWater stays in the drum'],
    ['CR line breaks', 'Not draining\rWater stays in the drum'],
    ['blank lines between paragraphs', 'Not draining\n\nStarted after a power cut'],
  ])('accepts ordinary multiline text with %s', (_label, symptom) => {
    const parsed = parseSymptom(symptom);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.symptom).toBe(symptom);
  });

  it('trims surrounding line breaks while keeping interior ones', () => {
    const parsed = parseSymptom('\r\n  Not draining\nLoud hum  \n');
    expect(parsed.success).toBe(true);
    expect(parsed.data?.symptom).toBe('Not draining\nLoud hum');
  });

  it('rejects a symptom made only of line breaks', () => {
    expect(parseSymptom('\n\r\n').success).toBe(false);
  });

  it.each([
    ['NUL', 'broken\u0000clue'],
    ['bell', 'broken\u0007clue'],
    ['tab', 'broken\tclue'],
    ['vertical tab', 'broken\u000Bclue'],
    ['form feed', 'broken\u000Cclue'],
    ['escape', 'broken\u001Bclue'],
    ['DEL', 'broken\u007Fclue'],
    ['C1 next line', 'broken\u0085clue'],
    ['C1 range end', 'broken\u009Fclue'],
    ['NUL alongside a line break', 'Not draining\n\u0000'],
  ])('rejects the unsafe control character %s', (_label, symptom) => {
    const parsed = parseSymptom(symptom);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe('Symptom contains control characters');
  });

  it('still rejects control characters in the brand and error code', () => {
    expect(
      createSessionSchema.safeParse({ brand: 'L\nG', symptom: 'Not draining' }).success,
    ).toBe(false);
    expect(
      createSessionSchema.safeParse({ applianceId, symptom: 'Not draining', errorCode: 'F\nE' }).success,
    ).toBe(false);
  });
});

describe('createSessionSchema universal intake (no appliance category)', () => {
  it.each([
    ['Dyson V15 vacuum', { brand: 'Dyson', modelNumber: 'V15 Detect', symptom: 'Vacuum pulses on and off' }],
    ['Philips air fryer', { brand: 'Philips', modelNumber: 'HD9252', errorCode: 'E2', symptom: 'Air fryer stops heating' }],
    ['Kenwood kettle', { brand: 'Kenwood', symptom: 'Kettle switches off before boiling' }],
    ['brand with no model number', { brand: 'Haier', symptom: 'Makes a loud noise' }],
    ['Unicode brand', { brand: 'Électrolux Ünïcode 海尔', symptom: 'Ne démarre pas' }],
  ])('accepts an arbitrary appliance: %s', (_label, body) => {
    const parsed = createSessionSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.brand).toBe(body.brand);
  });

  it('strips a client-sent category instead of requiring or storing it', () => {
    const parsed = createSessionSchema.parse({
      brand: 'Samsung',
      symptom: 'Not cooling',
      category: 'REFRIGERATOR',
    });
    expect(parsed).not.toHaveProperty('category');
    expect(parsed).toEqual({ brand: 'Samsung', symptom: 'Not cooling' });
  });

  it('treats model number and error code as optional and blank values as null', () => {
    expect(createSessionSchema.parse({ brand: 'LG', symptom: 'Not draining' })).toEqual({
      brand: 'LG',
      symptom: 'Not draining',
    });
    expect(
      createSessionSchema.parse({ brand: 'LG', modelNumber: '   ', errorCode: '', symptom: 'Not draining' }),
    ).toEqual({ brand: 'LG', modelNumber: null, errorCode: null, symptom: 'Not draining' });
    expect(
      createSessionSchema.parse({ brand: 'LG', modelNumber: null, errorCode: null, symptom: 'Not draining' }),
    ).toEqual({ brand: 'LG', modelNumber: null, errorCode: null, symptom: 'Not draining' });
  });

  it('rejects a missing or blank symptom', () => {
    expect(createSessionSchema.safeParse({ brand: 'LG' }).success).toBe(false);
    expect(createSessionSchema.safeParse({ brand: 'LG', symptom: '   ' }).success).toBe(false);
  });

  it('rejects a body with neither brand nor applianceId, or a blank brand', () => {
    expect(createSessionSchema.safeParse({ symptom: 'Not draining' }).success).toBe(false);
    expect(createSessionSchema.safeParse({ brand: '  ', symptom: 'Not draining' }).success).toBe(false);
  });

  it('parses manual and OCR-reviewed payloads with the same values to an identical input', () => {
    // Manual entry, typed by the user.
    const manual = { brand: 'Bosch', modelNumber: 'WGG244Z0GB', errorCode: 'E18', symptom: 'Not draining' };
    // Future sticker OCR: extracted values after user review/correction, with
    // the same shape and the same endpoint (surrounding whitespace from OCR).
    const ocrReviewed = { brand: ' Bosch ', modelNumber: ' WGG244Z0GB', errorCode: 'E18 ', symptom: 'Not draining\n' };
    expect(createSessionSchema.parse(ocrReviewed)).toEqual(createSessionSchema.parse(manual));
  });
});
