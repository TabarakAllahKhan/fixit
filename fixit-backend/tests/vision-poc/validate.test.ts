// Mocked responses only: these tests establish the validation logic, not the
// accuracy of the vision model.
import { describe, expect, it } from 'vitest';
import { loadInventory } from './lib/report.js';
import { extractionSchema, type Extraction } from './lib/request.js';
import { classify, metrics, modelShapeProblem, normalize, validateBrand, validateModel } from './lib/validate.js';

const read = (overrides: Partial<Extraction> = {}): Extraction => ({
  brand: 'Samsung',
  brandEvidence: '1-800-SAMSUNG(726-7864)',
  brandLegibility: 'clear',
  modelNumber: 'RT21M6215SG/AA',
  modelEvidence: 'MODEL CODE : RT21M6215SG/AA',
  modelLegibility: 'clear',
  modelAlternatives: [],
  ...overrides,
});
const model = (modelNumber: string, modelEvidence = `Model ${modelNumber}`, extra: Partial<Extraction> = {}) =>
  validateModel(read({ modelNumber, modelEvidence, ...extra }));

const inventory = await loadInventory();

describe('every labelled fixture accepts its exact printed values', () => {
  it.each(inventory.filter((f) => f.modelNumber))('$file', (fixture) => {
    expect(model(fixture.modelNumber!)).toMatchObject({ status: 'CONFIRMED', value: normalize(fixture.modelNumber!) });
    const brand = validateBrand(read({ brand: fixture.brand, brandEvidence: fixture.brand!.toUpperCase() }));
    expect(classify(brand, fixture.brand)).toMatch(/^CORRECT/);
  });
});

describe('normalisation', () => {
  it('applies NFKC, upper case and whitespace folding', () => {
    expect(normalize('  ｓprinter   Inverter\n30 ')).toBe('SPRINTER INVERTER 30');
  });
});

describe('brand', () => {
  it('confirms a known brand that is in the visible text', () => {
    expect(validateBrand(read())).toMatchObject({ value: 'SAMSUNG', status: 'CONFIRMED' });
  });
  it('rejects a brand that is not in the visible text', () => {
    expect(validateBrand(read({ brand: 'LG' })).status).toBe('REJECTED');
    expect(validateBrand(read({ brandEvidence: null })).status).toBe('REJECTED');
    expect(validateBrand(read({ brand: 'Sam' })).status).toBe('REJECTED');
  });
  it('does not confirm an unknown brand (Kenwood is not in the reviewed list)', () => {
    expect(validateBrand(read({ brand: 'Kenwood', brandEvidence: 'KENWOOD' })).status).toBe('UNCERTAIN');
  });
  it('does not confirm a partly legible brand, and accepts null', () => {
    expect(validateBrand(read({ brandLegibility: 'partial' })).status).toBe('UNCERTAIN');
    expect(validateBrand(read({ brand: null })).status).toBe('NONE');
  });
});

describe('model', () => {
  it('confirms multi-word and bracketed-suffix models', () => {
    expect(model('Sprinter Inverter 30', 'MODEL Sprinter Inverter 30').status).toBe('CONFIRMED');
    expect(model('TCC-36CHRA/U3(04)', 'Model | Indoor | TCC-36CHRA/U3(04)').status).toBe('CONFIRMED');
  });
  it('rejects fabricated, ungrounded and truncated values', () => {
    expect(model('RT21M6215SG/AA', 'Model RT99X').status).toBe('REJECTED');
    expect(model('RT21M6215SG', 'Model RT21M6215SG/AA').status).toBe('REJECTED');
    expect(model('KDC-1', 'Model KDC-1803S').status).toBe('REJECTED');
    expect(validateModel(read({ modelEvidence: null })).status).toBe('REJECTED');
  });
  it.each([
    ['KSDC1803051850009', 'Model KSDC1803051850009'],
    ['BEG24DBJ5', 'S/N : BEG24DBJ5'],
    ['DB68-04023A', 'P/N DB68-04023A'],
    ['DB68-04023A', 'PART NO DB68-04023A'],
    ['220-240V', 'Model 220-240V'],
    ['18000BTU/H', 'Model 18000BTU/H'],
    ['10.5KG', 'Model 10.5KG'],
    ['4.15MPA', 'Model 4.15MPa'],
    ['R410A', 'Model R410A'],
    ['R410A/1.32KG', 'Model R410A/1.32kg'],
    ['IPX4', 'Model IPX4'],
    ['IPX24', 'Model IPX24'],
    ['1-800-SAMSUNG', 'Model 1-800-SAMSUNG'],
    ['726-7864', 'Model 726-7864'],
    ['15-07-2016', 'Model 15-07-2016'],
    ['AIR CONDITIONER', 'Model AIR CONDITIONER'],
    ['CLASS 1', 'Model CLASS 1'],
    ['MODEL', 'Model MODEL'],
  ])('rejects %s', (value, evidence) => {
    expect(model(value, evidence).status).toBe('REJECTED');
  });
  it('accepts model shapes that resemble specifications', () => {
    for (const value of ['AB1234A', 'WW90T534DAW', 'KEC-1867S']) expect(modelShapeProblem(value)).toBeNull();
  });
  it('does not confirm a value without a model label, such as a barcode', () => {
    expect(model('KEC1867S', 'KEC1867S').status).toBe('UNCERTAIN');
  });
  it('does not confirm ambiguous readings, and accepts null', () => {
    expect(model('KDC-1803S', 'Model KDC-1803S', { modelLegibility: 'partial' }).status).toBe('UNCERTAIN');
    expect(model('KDC-1803S', 'Model KDC-1803S', { modelAlternatives: ['KDC-1808S'] }).status).toBe('UNCERTAIN');
    expect(validateModel(read({ modelNumber: null })).status).toBe('NONE');
  });
});

describe('outcomes and metrics', () => {
  const result = (value: string | null, status: 'CONFIRMED' | 'UNCERTAIN') => ({ value, status, reason: null });

  it('handles documented variations only', () => {
    expect(classify(result('AB-1/EU', 'CONFIRMED'), 'AB-1', ['AB-1/EU'])).toBe('CORRECT');
    expect(classify(result('SPRINTER INVERTER 30-I', 'CONFIRMED'), 'Sprinter Inverter 30')).toBe('FALSE_POSITIVE_ACCEPTED');
  });
  it('separates correct, abstention, missed and false positives', () => {
    expect(classify(result(null, 'UNCERTAIN'), null)).toBe('CORRECT_ABSTENTION');
    expect(classify(result(null, 'UNCERTAIN'), 'X-1')).toBe('MISSED');
    expect(classify(result('X-1', 'UNCERTAIN'), 'X-1')).toBe('CORRECT_UNCONFIRMED');
    expect(classify(result('X-2', 'UNCERTAIN'), 'X-1')).toBe('FALSE_POSITIVE_CAUGHT');
    expect(classify(result('X-2', 'CONFIRMED'), null)).toBe('FALSE_POSITIVE_ACCEPTED');
  });
  it('computes rates over the right denominators', () => {
    const rows = [
      { outcome: 'CORRECT', hasValue: true },
      { outcome: 'CORRECT_UNCONFIRMED', hasValue: true },
      { outcome: 'MISSED', hasValue: true },
      { outcome: 'CORRECT_ABSTENTION', hasValue: false },
    ] as const;
    expect(metrics([...rows])).toMatchObject({
      total: 4,
      exactAccuracy: 1 / 3,
      rawExactAccuracy: 2 / 3,
      abstentionRate: 0.5,
      missedRate: 1 / 3,
      falsePositiveAcceptedRate: 0,
    });
    expect(metrics([]).exactAccuracy).toBeNull();
  });
});

describe('response schema', () => {
  it('accepts a complete response and rejects malformed or extra fields', () => {
    expect(extractionSchema.safeParse(read()).success).toBe(true);
    expect(extractionSchema.safeParse({ ...read(), serialNumber: 'X' }).success).toBe(false);
    const { modelEvidence: _, ...missing } = read();
    expect(extractionSchema.safeParse(missing).success).toBe(false);
    expect(extractionSchema.safeParse({ ...read(), modelLegibility: 'high' }).success).toBe(false);
    expect(extractionSchema.safeParse({ ...read(), modelAlternatives: ['a', 'b', 'c', 'd'] }).success).toBe(false);
  });
});
