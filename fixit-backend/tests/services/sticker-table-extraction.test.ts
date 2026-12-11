// Extraction rules for the table-line fallback. Synthetic OCR passes only.
import { describe, expect, it } from 'vitest';
import {
  extractStickerData,
  modelReadingsFromPass,
  safeField,
  tableModelReadingsFromPass,
  type OcrPass,
} from '../../src/services/sticker-extraction.js';

/** One pass from words placed as [text, x, y]; 20 px tall, 10 px per character. */
function placed(entries: Array<[string, number, number]>, tableFallback = false, layout: 'sparse' | 'auto' = 'sparse'): OcrPass {
  const words = entries.map(([text, x, y]) => ({ text, confidence: 90, bbox: { x0: x, y0: y, x1: x + text.length * 10, y1: y + 20 } }));
  return { text: entries.map(([text]) => text).join(' '), words, profile: { layout, binarized: tableFallback }, tableFallback };
}
const row = (...texts: string[]): Array<[string, number, number]> => {
  let x = 0;
  return texts.map((text) => {
    const entry: [string, number, number] = [text, x, 0];
    x += text.length * 10 + 10;
    return entry;
  });
};
const tableRead = (...texts: string[]) => tableModelReadingsFromPass(placed(row(...texts), true));

describe('table fallback: Indoor/Outdoor sub-labels', () => {
  it.each(['Indoor', 'Outdoor'])('reads the value after %s on the model row', (sub) => {
    expect(tableRead('Model', sub, 'AB-24X')).toEqual(['AB-24X']);
    expect(tableRead('Model', sub, 'Unit', 'AB-24X')).toEqual(['AB-24X']);
  });

  it('reads both sub-rows of a label centred between them', () => {
    const merged = placed([['Model', 0, 15], ['Indoor', 80, 0], ['AB-24I', 200, 0], ['Outdoor', 80, 30], ['AB-24O', 200, 30]], true);
    expect(tableModelReadingsFromPass(merged).sort()).toEqual(['AB-24I', 'AB-24O']);
  });

  it('ignores sub-labels in rows away from the model label', () => {
    const weight = placed([['Model', 0, 0], ['Noise', 0, 120], ['Indoor', 80, 120], ['AB-24X', 200, 120]], true);
    expect(tableModelReadingsFromPass(weight)).toEqual([]);
  });

  it.each([['47dB'], ['220V'], ['47dB(A)'], ['1.5MPa']])('never takes the measurement %s', (value) => {
    expect(tableRead('Model', 'Indoor', value)).toEqual([]);
  });

  it('never takes a serial number', () => {
    expect(tableRead('Model', 'Indoor', 'S/N', 'AB12345')).toEqual([]);
    expect(tableRead('Model', 'S/N', 'AB12345')).toEqual([]);
  });

  it('needs a model label', () => {
    expect(tableRead('Weight', 'Indoor', 'AB-24X')).toEqual([]);
  });
});

describe('table fallback: bracketed suffix', () => {
  it.each(['TX-36CH/U3(04)', 'AB1234(A)', 'AB1234(X12)'])('keeps %s whole', (value) => {
    expect(tableRead('Model', value)).toEqual([value]);
    expect(tableRead('Model', 'Indoor', value)).toEqual([value]);
  });

  it('drops a table border after the bracket', () => {
    expect(tableRead('Model', 'AB1234(04)|')).toEqual(['AB1234(04)']);
  });

  it.each(['AB1234(04', 'AB1234(LONGER)','AB(04)', 'AB1234(04)X'])('rejects %s rather than trimming it', (value) => {
    expect(tableRead('Model', value)).toEqual([]);
  });

  it('is accepted by the response validator only as one final suffix', () => {
    const field = (value: string) => safeField({ value: null, status: 'UNCERTAIN', candidates: [value] }, 'modelNumber').status;
    expect(field('AB1234(04)')).toBe('UNCERTAIN');
    expect(field('AB(04)1234')).toBe('NOT_FOUND');
    expect(field('AB1234(04)(05)')).toBe('NOT_FOUND');
  });
});

describe('table fallback: scope', () => {
  it('leaves normal extraction unchanged', () => {
    expect(modelReadingsFromPass(placed(row('Model', 'Indoor', 'AB-24X')))).toEqual([]);
    expect(modelReadingsFromPass(placed(row('Model', 'AB1234(04)')))).toEqual([]);
  });

  it('drops multi-word readings', () => {
    expect(tableRead('Model', 'AES', 'KDG-1', '8038S')).toEqual([]);
  });
});

describe('extractStickerData: fallback readings are only ever suggestions', () => {
  const extract = (passes: OcrPass[]) => extractStickerData(passes, { lowResolution: false });
  const fallback = (value: string, layout: 'sparse' | 'auto' = 'sparse') => placed(row('Model', value), true, layout);
  const normal = (value: string, layout: 'sparse' | 'auto', binarized: boolean): OcrPass => ({
    ...placed(row('Model', value), false, layout),
    profile: { layout, binarized },
  });

  it('suggests, and never confirms, a value even when many fallback passes agree', () => {
    const passes = Array.from({ length: 8 }, (_, i) => fallback('AB-24X', i % 2 ? 'auto' : 'sparse'));
    // Make the profiles satisfy every DETECTED condition.
    passes.forEach((p, i) => (p.profile = { layout: p.profile.layout, binarized: i < 4 }));
    expect(extract(passes).modelNumber).toEqual({ value: null, status: 'UNCERTAIN', candidates: ['AB-24X'] });
  });

  it('offers both readings when the two fallback passes disagree', () => {
    expect(extract([fallback('TAC-24T3-PRO'), fallback('YAC-24T3-PRO', 'auto')]).modelNumber).toEqual({
      value: null,
      status: 'UNCERTAIN',
      candidates: ['TAC-24T3-PRO', 'YAC-24T3-PRO'],
    });
  });

  it('ignores the fallback when normal OCR read a model', () => {
    const detected = [false, true].flatMap((bin) => [normal('AB1234', 'sparse', bin), normal('AB1234', 'auto', bin)]);
    expect(extract([...detected, fallback('ZZ9999')])).toEqual(extract(detected));
    expect(extract(detected).modelNumber.status).toBe('DETECTED');
  });

  it('does not let empty fallback passes weaken a detected brand', () => {
    const branded = [false, true].flatMap((bin) =>
      (['sparse', 'auto'] as const).map((layout) => ({ ...placed(row('Samsung'), false, layout), profile: { layout, binarized: bin } })),
    );
    expect(extract([...branded, placed([], true), placed([], true, 'auto')]).brand.status).toBe('DETECTED');
  });
});

describe('extractStickerData: brand suggestion from fallback passes', () => {
  const extract = (passes: OcrPass[]) => extractStickerData(passes, { lowResolution: false });
  const brandOf = (passes: OcrPass[]) => extract(passes).brand;
  const fallback = (text: string, layout: 'sparse' | 'auto' = 'sparse') => placed(row(...text.split(' ')), true, layout);
  const both = (first: string, second: string) => [fallback(first), fallback(second, 'auto')];
  const normal = (text: string) =>
    [false, true].flatMap((binarized) =>
      (['sparse', 'auto'] as const).map((layout) => ({ ...placed(row(...text.split(' ')), false, layout), profile: { layout, binarized } })),
    );
  const suggested = (...candidates: string[]) => ({ value: null, status: 'UNCERTAIN', candidates });
  const nothing = { value: null, status: 'NOT_FOUND', candidates: [] };

  it('suggests a brand that both fallback passes read', () => {
    expect(brandOf([...normal('noise'), ...both('I) Dawlance', 'Dawlance')])).toEqual(suggested('Dawlance'));
  });

  it.each(['LG', 'GE', 'TCL', 'AEG'])('suggests the short brand %s when both fallback passes read it', (name) => {
    expect(brandOf(both(name, name))).toEqual(suggested(name));
  });

  it('treats two spellings of one manufacturer as agreement', () => {
    expect(brandOf(both('GE', 'General Electric'))).toEqual(suggested('GE'));
  });

  it.each(['Dawlance', 'LG', 'GE'])('does not suggest %s when only one pass read it', (name) => {
    expect(brandOf(both(name, 'noise'))).toEqual(nothing);
    expect(brandOf(both('noise', name))).toEqual(nothing);
    expect(brandOf([fallback(name)])).toEqual(nothing);
  });

  it.each([
    ['Samsung', 'Haier'],
    ['LG', 'GE'],
    ['Dawlance', 'LG'],
  ])('suggests nothing when one pass reads %s and the other %s', (first, second) => {
    expect(brandOf(both(first, second))).toEqual(nothing);
  });

  it('suggests only the brand both passes read', () => {
    expect(brandOf(both('Dawlance Haier', 'Dawlance'))).toEqual(suggested('Dawlance'));
  });

  it.each(['Dawiance', 'Acmecool', 'Lg', 'Brand: Acmecool'])('does not promote %s', (text) => {
    expect(brandOf(both(text, text))).toEqual(nothing);
  });

  it('stays UNCERTAIN however many fallback passes agree', () => {
    const passes = [false, true, false, true].flatMap((binarized) =>
      (['sparse', 'auto'] as const).map((layout) => ({ ...fallback('Samsung', layout), profile: { layout, binarized } })),
    );
    expect(brandOf(passes)).toEqual(suggested('Samsung'));
  });

  it.each([
    ['a detected', normal('TCL')],
    ['an uncertain', normal('TCL').slice(0, 1)],
    ['a labelled', [{ ...placed([]), text: 'Brand: Acmecool' }]],
  ])('leaves %s brand from normal OCR unchanged', (_, passes) => {
    expect(brandOf(passes).status).not.toBe('NOT_FOUND');
    expect(brandOf([...passes, ...both('Dawlance', 'Dawlance')])).toEqual(brandOf(passes));
  });

  it('keeps the TCL portable result: brand from normal OCR, model suggested by the fallback', () => {
    const result = extract([...normal('TCL'), ...both('Model TAC-12CPA/SL', 'Model TAC-12CPA/SL')]);
    expect(result.brand).toEqual({ value: 'TCL', status: 'DETECTED', candidates: ['TCL'] });
    expect(result.modelNumber).toEqual(suggested('TAC-12CPA/SL'));
  });

  it('does not change the model result', () => {
    const result = extract(both('Dawlance Model AB-24X', 'Dawlance Model AB-24X'));
    expect(result.modelNumber).toEqual(suggested('AB-24X'));
    expect(result.brand).toEqual(suggested('Dawlance'));
  });
});
