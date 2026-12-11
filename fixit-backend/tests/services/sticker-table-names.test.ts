// Tilted table rows, multi-word model names and specification rejection.
// Synthetic OCR passes only.
import { describe, expect, it } from 'vitest';
import {
  estimateRowSlope,
  extractStickerData,
  modelReadingsFromPass,
  normalizeModelToken,
  tableModelReadings,
  tableModelReadingsFromPass,
  type OcrPass,
} from '../../src/services/sticker-extraction.js';

/** A table row: the label cell starts at x 0, the value cell at x 400. */
type Row = [label: string, value: string];

/** A pass over rows 48 px apart, each line falling `slope` px per px to the right. */
function table(rows: Row[], { slope = 0, layout = 'sparse' as 'sparse' | 'auto', tableFallback = true } = {}): OcrPass {
  const words = rows.flatMap(([label, value], index) =>
    [
      [label, 0],
      [value, 400],
    ].flatMap(([cell, start]) => {
      let x = start as number;
      return (cell as string)
        .split(' ')
        .filter(Boolean)
        .map((text) => {
          const width = text.length * 15;
          const y = index * 48 + slope * (x + width / 2);
          const word = { text, confidence: 90, bbox: { x0: x, y0: y, x1: x + width, y1: y + 30 } };
          x += width + 10;
          return word;
        });
    }),
  );
  const text = rows.map((row) => row.join(' ')).join('\n');
  return { text, words, profile: { layout, binarized: tableFallback }, tableFallback };
}

const both = (rows: Row[], slope = 0) => [table(rows, { slope }), table(rows, { slope, layout: 'auto' })];
const modelOf = (passes: OcrPass[]) => extractStickerData(passes, { lowResolution: false }).modelNumber;
const suggested = (...candidates: string[]) => ({ value: null, status: 'UNCERTAIN', candidates });
const nothing = { value: null, status: 'NOT_FOUND', candidates: [] };

const OTHER_ROWS: Row[] = [
  ['Cooling Capacity', '18000Btu/h nominal value'],
  ['Power Source', 'single phase mains supply'],
];

describe('tilted table rows', () => {
  it.each([0.13, -0.13])('measures a tilt of %s from neighbouring words', (slope) => {
    expect(estimateRowSlope(table(OTHER_ROWS, { slope }).words)).toBeCloseTo(slope, 2);
  });

  it('reports no tilt when there are too few neighbouring words to judge', () => {
    expect(estimateRowSlope(table([['Model', 'AB-24X']], { slope: 0.13 }).words)).toBe(0);
  });

  it.each([0, 0.13, -0.13])('pairs a model label with the value on its own row at tilt %s', (slope) => {
    expect(tableModelReadingsFromPass(table([['Model', 'AB-24X'], ...OTHER_ROWS], { slope }))).toEqual(['AB-24X']);
  });

  it.each([
    [0.13, [['Reference', 'ZZ-900'], ['Outdoor Model', '']]],
    [-0.13, [['Outdoor Model', ''], ['Reference', 'ZZ-900']]],
  ] as Array<[number, Row[]]>)('never takes a neighbouring row’s value for an empty cell (tilt %s)', (slope, rows) => {
    expect(tableModelReadingsFromPass(table([...rows, ...OTHER_ROWS], { slope }))).toEqual([]);
  });

  it.each([0.13, -0.13])('keeps indoor and outdoor values on their own rows (tilt %s)', (slope) => {
    const rows: Row[] = [['Indoor Model', 'Coolmax Inverter 30-I'], ['Outdoor Model', ''], ...OTHER_ROWS];
    expect(tableModelReadings(both(rows, slope))).toEqual([['COOLMAX INVERTER 30-I'], ['COOLMAX INVERTER 30-I']]);
  });

  it('does not level normal OCR passes', () => {
    const pass = table([['Model', 'AB-24X'], ...OTHER_ROWS], { slope: 0.13, tableFallback: false });
    expect(modelReadingsFromPass(pass)).toEqual([]);
  });
});

describe('multi-word model names', () => {
  const named = (value: string, label = 'Model'): Row[] => [[label, value], ...OTHER_ROWS];

  it.each([
    ['Coolmax Inverter 30', 'COOLMAX INVERTER 30'],
    ['Coolmax 30-I', 'COOLMAX 30-I'],
    ['COOLMAX Plus Inverter 18HC', 'COOLMAX PLUS INVERTER 18HC'],
  ])('suggests %s beside a model label, never confirming it', (printed, expected) => {
    expect(modelOf(both(named(printed), 0.13))).toEqual(suggested(expected));
  });

  it('stays UNCERTAIN however many passes agree', () => {
    const passes = [false, true, false, true].flatMap((binarized) =>
      both(named('Coolmax Inverter 30')).map((pass) => ({ ...pass, profile: { ...pass.profile, binarized } })),
    );
    expect(modelOf(passes)).toEqual(suggested('COOLMAX INVERTER 30'));
  });

  it('needs the label in only one pass when the other reads the same words', () => {
    const [labelled] = both(named('Coolmax Inverter 30'));
    const unlabelled = table(named('Coolmax Inverter 30', 'MODE('), { layout: 'auto' });
    expect(modelOf([labelled, unlabelled])).toEqual(suggested('COOLMAX INVERTER 30'));
  });

  it.each([
    ['one pass alone', [table(named('Coolmax Inverter 30'))]],
    ['two passes that disagree', [table(named('Coolmax Inverter 30')), table(named('Coolmax Inverter 304'), { layout: 'auto' })]],
    ['passes with no model label', both(named('Coolmax Inverter 30', 'Series'))],
    ['a name away from the label', both([['Model', ''], ['Series', 'Coolmax Inverter 30']])],
  ])('suggests nothing from %s', (_, passes) => {
    expect(modelOf(passes)).toEqual(nothing);
  });

  it.each([
    'coolmax inverter 30',
    'Coolmax Inverter',
    'Split Type 30',
    'Air Conditioner 12000',
    'Cooling Capacity 18000',
    'Rated Power 1755',
    'Inverter 30kg',
    'Inverter 1755W',
    'Inverter 15 Ton',
    'Refrigerant R410A',
    'One Two Three Four 30',
  ])('does not read "%s" as a model', (printed) => {
    expect(modelOf(both(named(printed)))).toEqual(nothing);
  });
});

describe('specifications are never models', () => {
  it.each([
    '220V', '220-240V', '220-240V~', '220V/50HZ', '50-60Hz', '1755W', '2.5kW', '10.5kg/30kg', '18000Btu/h', '4.2MPa',
    '12.0A', 'R410A', 'R-410A', 'R410A/1.3kg', 'R134a', 'R600a', 'IP24', 'IPX4',
  ])('rejects %s after a model label', (value) => {
    expect(normalizeModelToken(value)).toBeNull();
    expect(modelReadingsFromPass(table([['Model', value]], { tableFallback: false }))).toEqual([]);
    expect(tableModelReadingsFromPass(table([['Model', value]]))).toEqual([]);
  });

  it.each(['TAC-12CPA/SL', 'RT21M6215SG/AA', 'KEC-1867S', 'WW90T534DAW', 'AB1234A', 'GR-B247W', 'R2D2-500', 'MS-12HRN1', '2000W-X1'])(
    'still reads the model %s',
    (value) => {
      expect(modelReadingsFromPass(table([['Model', value]], { tableFallback: false }))).toEqual([value]);
    },
  );
});
