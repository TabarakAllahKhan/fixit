// Pure extraction rules for model-sticker OCR. Synthetic OCR passes only: no
// image, no Tesseract, no sharp.
import { describe, expect, it } from 'vitest';
import {
  aggregateReadings,
  brandReadingsFromPass,
  extractStickerData,
  modelReadingsFromPass,
  normalizeModelToken,
  PARTIAL_MESSAGE,
  RETAKE_MESSAGE,
  safeField,
  UNCERTAIN_MESSAGE,
  type OcrPass,
  type OcrPassProfile,
  type OcrWord,
  type PassReadings,
} from '../../src/services/sticker-extraction.js';

// The production pass order: each variant read with both layouts.
const PROFILES: OcrPassProfile[] = [
  { layout: 'sparse', binarized: false },
  { layout: 'auto', binarized: false },
  { layout: 'sparse', binarized: true },
  { layout: 'auto', binarized: true },
  { layout: 'sparse', binarized: false },
  { layout: 'auto', binarized: false },
  { layout: 'sparse', binarized: true },
  { layout: 'auto', binarized: true },
];

/** Readings per pass, assigned the production profiles in order. */
function passes(...readings: string[][]): PassReadings[] {
  return readings.map((r, i) => ({ readings: r, profile: PROFILES[i % PROFILES.length] }));
}

/** Readings with explicit profiles. */
function withProfiles(entries: Array<[string[], OcrPassProfile]>): PassReadings[] {
  return entries.map(([readings, profile]) => ({ readings, profile }));
}

const V = 'RT21M6215SG/AA';
const sparseGrey: OcrPassProfile = { layout: 'sparse', binarized: false };
const autoGrey: OcrPassProfile = { layout: 'auto', binarized: false };
const sparseBin: OcrPassProfile = { layout: 'sparse', binarized: true };

// Builds a pass from rows of words; each row is 20 px tall, words 10 px apart.
function pass(rows: string[][], extraText = '', profile: OcrPassProfile = PROFILES[0]): OcrPass {
  const words: OcrWord[] = [];
  rows.forEach((row, rowIndex) => {
    let x = 0;
    for (const text of row) {
      const width = text.length * 10;
      words.push({ text, confidence: 90, bbox: { x0: x, y0: rowIndex * 30, x1: x + width, y1: rowIndex * 30 + 20 } });
      x += width + 10;
    }
  });
  return { text: rows.map((row) => row.join(' ')).join('\n') + extraText, words, profile };
}

/** The same OCR output under all eight production profiles. */
function everyProfile(rows: string[][]): OcrPass[] {
  return PROFILES.map((profile) => pass(rows, '', profile));
}

describe('normalizeModelToken', () => {
  it('keeps the printed characters and only trims edge punctuation', () => {
    expect(normalizeModelToken('RT21M6215SG/AA')).toBe('RT21M6215SG/AA');
    expect(normalizeModelToken(':ww80t3040ww.')).toBe('WW80T3040WW');
  });

  it('never substitutes look-alike characters', () => {
    expect(normalizeModelToken('RT2IM62I5SG/AA')).toBe('RT2IM62I5SG/AA');
    expect(normalizeModelToken('W0O1')).toBe('W0O1');
  });

  it('rejects words, phone numbers, labels and odd characters', () => {
    expect(normalizeModelToken('SAMSUNG')).toBeNull();
    expect(normalizeModelToken('1-800-726-7864')).toBeNull();
    expect(normalizeModelToken('A1')).toBeNull();
    expect(normalizeModelToken('RT21(M6)')).toBeNull();
    expect(normalizeModelToken('X'.repeat(29) + '12')).toBeNull();
  });

  it.each(['1-800-SAMSUNG', '1.888.GE-CARES', '1-877-4MY-HOME'])(
    'rejects the toll-free number %s',
    (value) => {
      expect(normalizeModelToken(value)).toBeNull();
    },
  );

  it.each(['1800-AB', '800-ABC12', '1-900-XY12', 'WM1800-HVA'])('keeps %s, which is not a toll-free number', (value) => {
    expect(normalizeModelToken(value)).toBe(value);
  });
});

describe('modelReadingsFromPass', () => {
  it('reads the value to the right of a model label, skipping label words', () => {
    expect(modelReadingsFromPass(pass([['MODEL', 'CODE', ':', V]]))).toEqual([V]);
    expect(modelReadingsFromPass(pass([['Model', 'No.', 'WW80T3040WW']]))).toEqual(['WW80T3040WW']);
    expect(modelReadingsFromPass(pass([['CODE', 'DE', 'MODÈLE', ':', V]]))).toEqual([V]);
  });

  it('reads a value printed directly under the label', () => {
    expect(modelReadingsFromPass(pass([['MODEL'], ['KDF4521AS']]))).toEqual(['KDF4521AS']);
  });

  it('ignores identifiers that are not next to a model label', () => {
    expect(modelReadingsFromPass(pass([['S/N:', '0EG24GDB500248'], ['1-800-SAMSUNG']]))).toEqual([]);
    expect(modelReadingsFromPass(pass([['WW80T3040WW']]))).toEqual([]);
  });

  it('stops at a serial or part label instead of reading its value', () => {
    expect(modelReadingsFromPass(pass([['MODEL', 'S/N', '0EG24GDB500248']]))).toEqual([]);
    expect(modelReadingsFromPass(pass([['MODEL'], ['SERIAL', 'X123456']]))).toEqual([]);
  });

  it('does not take a value from far below the label', () => {
    expect(modelReadingsFromPass(pass([['MODEL'], ['For'], ['ABC1234']]))).toEqual([]);
  });

  it('reads the value after "MODEL NAME" and "ModelName"', () => {
    expect(modelReadingsFromPass(pass([['MODEL', 'NAME', V]]))).toEqual([V]);
    expect(modelReadingsFromPass(pass([['Model', 'Name', ':', V]]))).toEqual([V]);
    expect(modelReadingsFromPass(pass([['ModelName', V]]))).toEqual([V]);
    expect(modelReadingsFromPass(pass([['ModelName:'], [V]]))).toEqual([V]);
  });

  it.each([
    ['MODEL:RT21', 'RT21'],
    ['Model.No:WW90', 'WW90'],
    ['TYPE#AB1234', 'AB1234'],
    ['MODEL:AB12.5', 'AB12.5'],
    ['Model.Name:WW90', 'WW90'],
    ['MODEL.:#KDF4521AS', 'KDF4521AS'],
    [`M/N:${V}`, V],
  ])('splits the glued token %s after its longest label prefix', (token, value) => {
    expect(modelReadingsFromPass(pass([[token]]))).toEqual([value]);
  });

  it('never splits a token that has no separator', () => {
    for (const token of ['MODELRT21', 'MODELNOWW90', 'TYPEAB1234', 'MODEL-RT21', 'MODEL/RT21']) {
      expect(modelReadingsFromPass(pass([[token]]))).toEqual([]);
    }
  });

  it('never reads a glued serial or part number as the model', () => {
    for (const token of ['S/N:0EG24GDB500248', 'P/N#DA97-12345A', 'SerialNo.X123456', 'MODEL.SERNO.X123456', 'MODEL:S/N:X123456']) {
      expect(modelReadingsFromPass(pass([[token]]))).toEqual([]);
    }
  });

  it('ignores a glued token whose value is empty, invalid or not after a model label', () => {
    for (const token of ['MODEL:', 'Model.No:', 'MODEL:A1', 'MODEL:SAMSUNG', 'MODEL:1234567', 'MODEL:RT21(M6)', 'VOLTS:AB1234']) {
      expect(modelReadingsFromPass(pass([[token]]))).toEqual([]);
    }
  });

  it('counts a value read both glued and next to a label once per pass', () => {
    expect(modelReadingsFromPass(pass([[`MODEL:${V}`], ['MODEL', V]]))).toEqual([V]);
  });
});

describe('brandReadingsFromPass', () => {
  it('finds a known brand printed anywhere, e.g. inside a phone mnemonic', () => {
    expect(brandReadingsFromPass(pass([['1-800-SAMSUNG(726-7864)']]))).toEqual(['Samsung']);
  });

  it('never derives a brand from a model prefix', () => {
    expect(brandReadingsFromPass(pass([['MODEL', 'WF45R6100AW']]))).toEqual([]);
  });

  it('requires capitals for very short brand names, which are common OCR noise', () => {
    expect(brandReadingsFromPass(pass([['Ge', 'lg']]))).toEqual([]);
    expect(brandReadingsFromPass(pass([['LG', 'ELECTRONICS']]))).toEqual(['LG']);
  });
});

/** One pass with explicitly placed words: [text, x0, x1, y0, y1]. */
function placed(entries: Array<[string, number, number, number, number]>): OcrPass {
  const words = entries.map(([text, x0, x1, y0, y1]) => ({ text, confidence: 90, bbox: { x0, y0, x1, y1 } }));
  return { text: entries.map(([text]) => text).join(' '), words, profile: PROFILES[0] };
}

describe('modelReadingsFromPass: multi-word models', () => {
  it('joins a series word with the closely spaced words after it', () => {
    expect(modelReadingsFromPass(pass([['Model', 'MONO', '30', 'SL-I']]))).toEqual(['MONO 30 SL-I']);
    expect(modelReadingsFromPass(pass([['Model', 'No.', ':', 'KDL', '40W600']]))).toEqual(['KDL 40W600']);
  });

  it.each(['SL-I', 'SL-1', 'SL-T', 'SL.1'])('keeps the printed suffix %s without correcting it', (suffix) => {
    expect(modelReadingsFromPass(pass([['Model', 'MONO', '30', suffix]]))).toEqual([`MONO 30 ${suffix}`]);
  });

  // Word boxes measured on a real tilted two-column sticker: "30" overlaps the
  // label's row by less than half, so words must be chained to each other.
  it('follows a tilted row across a wide label-to-value column gap', () => {
    const tilted = placed([
      ['Model', 144, 219, 252, 280],
      ['MONO', 509, 583, 265, 293],
      ['30', 591, 616, 269, 294],
      ['SL-I', 624, 674, 269, 296],
    ]);
    expect(modelReadingsFromPass(tilted)).toEqual(['MONO 30 SL-I']);
  });

  it('does not join words from a neighbouring column', () => {
    const columns = placed([
      ['Model', 0, 60, 0, 25],
      ['MONO', 200, 270, 0, 25],
      ['30', 278, 300, 0, 25],
      ['220-240V', 450, 540, 0, 25],
    ]);
    expect(modelReadingsFromPass(columns)).toEqual(['MONO 30']);
    const farNumber = placed([
      ['Model', 0, 60, 0, 25],
      ['MONO', 200, 270, 0, 25],
      ['30', 400, 422, 0, 25],
    ]);
    expect(modelReadingsFromPass(farNumber)).toEqual([]);
  });

  it('does not join words from the rows above or below', () => {
    const rows = [
      ['Model', 'MONO', '30'],
      ['Rated', 'Voltage', '220-240V'],
    ];
    expect(modelReadingsFromPass(pass(rows))).toEqual(['MONO 30']);
  });

  it.each([
    [['MODEL', 'AC', '220V']],
    [['MODEL', 'DC', '12', 'V']],
    [['MODEL', 'MONO', '30', '50HZ']],
    [['MODEL', 'MONO', '220-240V~']],
    [['MODEL', 'MONO', '18000BTU/H']],
    [['MODEL', 'MONO', '10', 'KG']],
    [['MODEL', 'IP', '24']],
    [['MODEL', 'YEAR', '2024']],
    [['TYPE', 'HFC', '134A']],
    [['MODEL', 'RATED', '5']],
    [['MODEL', 'SERIAL', '12345']],
    [['MODEL', 'MONO', 'S/N', '12345']],
  ])('never reads specification text as a model: %j', (row) => {
    expect(modelReadingsFromPass(pass([row]))).toEqual([]);
  });

  it.each([
    [['Model', 'Mono', '30']], // not printed in capitals
    [['MODEL', 'SEE', 'PAGE', '30']], // no digits straight after the first word
    [['MODEL', 'MONO']], // no digits at all
    [['MODEL', 'ONE', '2', 'THREE', '4', 'FIVE']], // too long to be a model
    [['MONO', '30', 'SL-I']], // no model label
  ])('does not join %j', (row) => {
    expect(modelReadingsFromPass(pass([row]))).toEqual([]);
  });

  it('leaves a single-word model exactly as before', () => {
    expect(modelReadingsFromPass(pass([['MODEL', 'WW80T3040WW', 'A', '30']]))).toEqual(['WW80T3040WW']);
  });
});

describe('extractStickerData: multi-word models are suggestions only', () => {
  it('stays UNCERTAIN even when every pass agrees', () => {
    const data = extractStickerData(everyProfile([['Model', 'MONO', '30', 'SL-I']]), { lowResolution: false });
    expect(data.modelNumber).toEqual({ value: null, status: 'UNCERTAIN', candidates: ['MONO 30 SL-I'] });
  });

  it('offers each reading of an ambiguous character', () => {
    const readings = ['SL-1', 'SL-1', 'SL', 'SL-I', 'SL-1', 'SL.1'];
    const mixed = readings.map((suffix, i) => pass([['Model', 'MONO', '30', suffix]], '', PROFILES[i]));
    expect(extractStickerData(mixed, { lowResolution: false }).modelNumber).toEqual({
      value: null,
      status: 'UNCERTAIN',
      candidates: ['MONO 30 SL-1', 'MONO 30 SL-I', 'MONO 30 SL.1'],
    });
  });
});

describe('TCL and Dawlance brands', () => {
  it.each([
    ['TCL', 'TCL'],
    ['Dawlance', 'Dawlance'],
    ['DAWLANCE (PVT.) LIMITED', 'Dawlance'],
  ])('reads %s', (text, brand) => {
    expect(brandReadingsFromPass(pass([[text]]))).toEqual([brand]);
  });

  it('does not accept a misread or lower-case TCL, or a longer word containing a brand', () => {
    for (const text of ['rCL', 'Tcl', 'TCLX', 'Dawlances']) {
      expect(brandReadingsFromPass(pass([[text]]))).toEqual([]);
    }
  });

  it('is DETECTED when seven of eight passes read TCL and one misreads it', () => {
    const seven = PROFILES.map((profile, i) => pass([[i === 7 ? 'rCL' : 'TCL']], '', profile));
    expect(extractStickerData(seven, { lowResolution: false }).brand).toEqual({
      value: 'TCL',
      status: 'DETECTED',
      candidates: ['TCL'],
    });
  });
});

describe('extractStickerData: labelled brand outside the known list', () => {
  const brandOf = (rows: string[][]) => extractStickerData(everyProfile(rows), { lowResolution: false }).brand;

  it.each([[['Brand:', 'Orient']], [['BRAND', ':', 'Orient']], [['Brand', 'Name:', 'Orient']], [['Brand:Orient']]])(
    'offers %j as a suggestion, never as DETECTED',
    (row) => {
      expect(brandOf([row])).toEqual({ value: null, status: 'UNCERTAIN', candidates: ['Orient'] });
    },
  );

  it.each([
    [['Orient']], // no label
    [['Brand', 'Orient']], // no colon
    [['Brand', 'new', 'appliance']],
    [['Brand:', 'New']],
    [['Brand:', 'AB1234']],
    [['Brand:', 'Orient', 'Cooling', 'Capacity']],
    [['Manufactured', 'Date:', 'January']],
  ])('does not guess a brand from %j', (row) => {
    expect(brandOf([row]).status).toBe('NOT_FOUND');
  });

  it('prefers a known brand over a labelled unknown one', () => {
    expect(brandOf([['Brand:', 'Orient'], ['SAMSUNG']]).value).toBe('Samsung');
  });
});

describe('aggregateReadings: DETECTED rule', () => {
  it('is NOT_FOUND when no pass read anything', () => {
    expect(aggregateReadings(passes([], [], [], [], [], [], [], []))).toEqual({
      value: null,
      status: 'NOT_FOUND',
      candidates: [],
    });
  });

  it('is DETECTED when all eight passes read the same value', () => {
    expect(aggregateReadings(passes([V], [V], [V], [V], [V], [V], [V], [V]))).toEqual({
      value: V,
      status: 'DETECTED',
      candidates: [V],
    });
  });

  it('is DETECTED when some passes read nothing but every reading agrees', () => {
    expect(aggregateReadings(passes([V], [V], [V], [V], [V], [V], [], [])).status).toBe('DETECTED');
  });

  it('regression: two agreeing passes are no longer enough (correlated passes)', () => {
    expect(aggregateReadings(passes([V], [V], [], [], [], [], [], []))).toEqual({
      value: null,
      status: 'UNCERTAIN',
      candidates: [V],
    });
    expect(aggregateReadings(passes([V], [V], [V], [], [], [], [], [])).status).toBe('UNCERTAIN');
  });

  it('requires support from both layouts', () => {
    const sparseOnly = withProfiles([
      [[V], sparseGrey], [[V], sparseBin], [[V], sparseGrey], [[V], sparseBin],
      [[], autoGrey], [[], autoGrey], [[], autoGrey], [[], autoGrey],
    ]);
    expect(aggregateReadings(sparseOnly).status).toBe('UNCERTAIN');
  });

  it('requires support from both binarised and non-binarised images', () => {
    const greyOnly = withProfiles([
      [[V], sparseGrey], [[V], autoGrey], [[V], sparseGrey], [[V], autoGrey],
      [[], sparseBin], [[], sparseBin], [[], sparseBin], [[], sparseBin],
    ]);
    expect(aggregateReadings(greyOnly).status).toBe('UNCERTAIN');
  });

  it('requires at least half of all passes that ran', () => {
    // Four supporting passes covering every pipeline, but out of ten that ran.
    const ten = passes([V], [V], [V], [V], [], [], [], [], [], []);
    expect(aggregateReadings(ten).status).toBe('UNCERTAIN');
  });

  it('is UNCERTAIN on any look-alike conflict, even against a 7-to-1 majority', () => {
    const result = aggregateReadings(passes([V], [V], [V], [V], [V], [V], [V], ['RT21M62155G/AA']));
    expect(result).toEqual({ value: null, status: 'UNCERTAIN', candidates: [V, 'RT21M62155G/AA'] });
  });

  it('regression: the real Samsung sticker pattern (6 agree, 2 look-alike variants) stays UNCERTAIN', () => {
    // Per-pass readings observed with real Tesseract on the user's 231x169 photo.
    const observed = passes([V], [V], [V], [V], [V], ['RT21M6215SGAA'], [V], ['RT21M62155G/AA']);
    const result = aggregateReadings(observed);
    expect(result.status).toBe('UNCERTAIN');
    expect(result.value).toBeNull();
    expect(result.candidates[0]).toBe(V);
    expect(result.candidates).toHaveLength(3);
  });

  it('tolerates an occasional truncated read but counts its pass against the share', () => {
    expect(aggregateReadings(passes([V], [V], [V], [V], [V], [V], [V], ['RT21M6'])).status).toBe('DETECTED');
    // Four full reads + three truncated: support 4 of 7 reading passes < 75%.
    const manyTruncated = passes([V], [V], [V], [V], ['RT21M6'], ['RT21M6'], ['RT21M6'], []);
    expect(aggregateReadings(manyTruncated).status).toBe('UNCERTAIN');
    // A truncation read as often as the full value is a competing value.
    expect(aggregateReadings(passes(['RT21M6'], ['RT21M6'], [V], [V])).status).toBe('UNCERTAIN');
  });

  it('is UNCERTAIN when the deadline left fewer than four passes', () => {
    expect(aggregateReadings(passes([V], [V], [V])).status).toBe('UNCERTAIN');
  });

  it('offers at most three candidates', () => {
    expect(aggregateReadings(passes(['AB12'], ['CD34'], ['EF56'], ['GH78'])).candidates).toHaveLength(3);
  });
});

describe('safeField', () => {
  it('turns an over-long or malformed value into NOT_FOUND instead of truncating it', () => {
    const long = 'A1'.repeat(41);
    expect(safeField({ value: long, status: 'DETECTED', candidates: [long] }, 'modelNumber').status).toBe('NOT_FOUND');
    expect(safeField({ value: 'bad\u0000', status: 'DETECTED', candidates: ['bad\u0000'] }, 'brand').status).toBe('NOT_FOUND');
    expect(safeField({ value: 'X1', status: 'UNCERTAIN', candidates: [] }, 'modelNumber').status).toBe('NOT_FOUND');
  });
});

describe('extractStickerData', () => {
  const sticker = [['MODEL', 'CODE', V], ['1-800-SAMSUNG']];

  it('reports brand and model independently', () => {
    expect(extractStickerData(everyProfile(sticker), { lowResolution: false })).toEqual({
      brand: { value: 'Samsung', status: 'DETECTED', candidates: ['Samsung'] },
      modelNumber: { value: V, status: 'DETECTED', candidates: [V] },
      message: null,
    });
  });

  it('gives glued readings no extra weight: 3 supporting passes of 8 stay UNCERTAIN', () => {
    const three = PROFILES.map((profile, i) => pass(i < 3 ? [[`MODEL:${V}`]] : [['~~']], '', profile));
    expect(extractStickerData(three, { lowResolution: false }).modelNumber).toEqual({
      value: null,
      status: 'UNCERTAIN',
      candidates: [V],
    });
  });

  it('stays UNCERTAIN when a glued reading conflicts with the others', () => {
    const mixed = everyProfile(sticker);
    mixed[7] = pass([['MODEL:RT21M62155G/AA']], '', PROFILES[7]);
    expect(extractStickerData(mixed, { lowResolution: false }).modelNumber).toEqual({
      value: null,
      status: 'UNCERTAIN',
      candidates: [V, 'RT21M62155G/AA'],
    });
  });

  it('asks for a retake when nothing could be read', () => {
    const data = extractStickerData(everyProfile([['~~']]), { lowResolution: true });
    expect(data.brand.status).toBe('NOT_FOUND');
    expect(data.modelNumber.status).toBe('NOT_FOUND');
    expect(data.message).toBe(RETAKE_MESSAGE);
  });

  it('explains uncertain and partial results; low resolution is only an advisory hint', () => {
    const mixed = everyProfile(sticker);
    mixed[7] = pass([['MODEL', 'RT21M62155G/AA'], ['SAMSUNG']], '', PROFILES[7]);
    const uncertain = extractStickerData(mixed, { lowResolution: true });
    expect(uncertain.brand.status).toBe('DETECTED');
    expect(uncertain.modelNumber.status).toBe('UNCERTAIN');
    expect(uncertain.message?.startsWith(UNCERTAIN_MESSAGE)).toBe(true);
    expect(uncertain.message).toContain('closer');

    expect(extractStickerData(everyProfile([['SAMSUNG']]), { lowResolution: false }).message).toBe(PARTIAL_MESSAGE);
  });
});

describe('bilingual model labels', () => {
  const read = (...row: string[]) => modelReadingsFromPass(pass([row]));

  it.each([
    [['MODEL/MODÈLE', ':', 'LRYXC2606S']],
    [['MODEL/MODELE:', 'LRYXC2606S']],
    [['MODEL', '/', 'MODÈLE', ':', 'LRYXC2606S']],
    [['MODEL/MODÈLE:LRYXC2606S']],
    [['MODEL:', 'LRYXC2606S']],
    [['M/N', 'LRYXC2606S']],
  ])('reads the value after %j', (row) => {
    expect(read(...row)).toEqual(['LRYXC2606S']);
  });

  it.each(['MODEL/SERIAL', 'SERIAL/MODEL', 'INPUT/MODEL', '/'])('does not treat %s as a label', (label) => {
    expect(read(label, 'LRYXC2606S')).toEqual([]);
  });
});
