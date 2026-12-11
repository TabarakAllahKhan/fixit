// Deadline behaviour of the Tesseract sticker engine. tesseract.js is MOCKED
// so recognitions can hang on purpose; no real OCR runs here.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { createWorker } = vi.hoisted(() => ({ createWorker: vi.fn() }));
vi.mock('tesseract.js', () => ({
  default: { createWorker, OEM: { LSTM_ONLY: 1 }, PSM: { SPARSE_TEXT: '11', AUTO: '3' } },
}));

import { extractStickerData } from '../../src/services/sticker-extraction.js';
import {
  prepareStickerImage,
  TABLE_FALLBACK_MIN_MS,
  tesseractStickerEngine,
  type LazyStickerVariant,
  type PreparedStickerImage,
  type StickerVariant,
} from '../../src/services/sticker-scan.service.js';

const variant = (name: string, binarized: boolean): StickerVariant => ({ png: Buffer.from(name), binarized, width: 1000, height: 750 });

const lazy = (value: StickerVariant): LazyStickerVariant => () => Promise.resolve(value);

const image: PreparedStickerImage = {
  variants: [variant('a', false), variant('b', true)],
  originalLongEdge: 500,
};

const ocrResult = { data: { text: 'MODEL AB1234', blocks: [] } };

function fakeWorker(recognize: () => Promise<unknown>) {
  return { setParameters: vi.fn().mockResolvedValue({}), recognize: vi.fn(recognize), terminate: vi.fn().mockResolvedValue(undefined) };
}

afterEach(() => {
  createWorker.mockReset();
});

describe('tesseractStickerEngine deadline', () => {
  it('runs every variant with both layouts and terminates the worker', async () => {
    const worker = fakeWorker(() => Promise.resolve(ocrResult));
    createWorker.mockResolvedValue(worker);
    const passes = await tesseractStickerEngine.readPasses(image, { deadline: Date.now() + 5_000 });
    expect(passes.map((p) => p.profile)).toEqual([
      { layout: 'sparse', binarized: false },
      { layout: 'auto', binarized: false },
      { layout: 'sparse', binarized: true },
      { layout: 'auto', binarized: true },
    ]);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('kills a recognition that is still running at the deadline and returns completed passes', async () => {
    let calls = 0;
    // First pass completes; the second never finishes on its own.
    const worker = fakeWorker(() => (++calls === 1 ? Promise.resolve(ocrResult) : new Promise(() => undefined)));
    createWorker.mockResolvedValue(worker);

    const started = Date.now();
    const passes = await tesseractStickerEngine.readPasses(image, { deadline: started + 150 });
    const elapsed = Date.now() - started;

    expect(passes).toHaveLength(1);
    expect(elapsed).toBeGreaterThanOrEqual(140);
    expect(elapsed).toBeLessThan(1_000);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('does not surface a late rejection from the killed recognition', async () => {
    let rejectLate: (error: Error) => void = () => undefined;
    const worker = fakeWorker(() => new Promise((_, reject) => { rejectLate = reject; }));
    createWorker.mockResolvedValue(worker);
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      await expect(tesseractStickerEngine.readPasses(image, { deadline: Date.now() + 50 })).resolves.toEqual([]);
      rejectLate(new Error('worker terminated'));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('gives up when the worker does not start in time, and kills it once it does', async () => {
    const worker = fakeWorker(() => Promise.resolve(ocrResult));
    let start: (w: typeof worker) => void = () => undefined;
    createWorker.mockReturnValue(new Promise((resolve) => { start = resolve; }));

    const started = Date.now();
    await expect(tesseractStickerEngine.readPasses(image, { deadline: started + 100 })).resolves.toEqual([]);
    expect(Date.now() - started).toBeLessThan(1_000);

    start(worker);
    await vi.waitFor(() => expect(worker.terminate).toHaveBeenCalledTimes(1));
    expect(worker.recognize).not.toHaveBeenCalled();
  });

  it('starts no worker when the deadline has already passed', async () => {
    const passes = await tesseractStickerEngine.readPasses(image, { deadline: Date.now() - 1 });
    expect(passes).toEqual([]);
    expect(createWorker).not.toHaveBeenCalled();
  });

  it('stops between passes once the deadline passes, even if work settles instantly', async () => {
    const deadline = Date.now() + 60;
    const worker = fakeWorker(async () => {
      // Each pass "finishes" instantly but the clock moves past the deadline.
      while (Date.now() < deadline) await new Promise((resolve) => setImmediate(resolve));
      return ocrResult;
    });
    createWorker.mockResolvedValue(worker);
    const passes = await tesseractStickerEngine.readPasses(image, { deadline });
    expect(passes.length).toBeLessThan(4);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });
});

describe('tesseractStickerEngine high-resolution refinement', () => {
  const crop = [lazy(variant('c', false)), lazy(variant('d', true))];
  const FULL_FRAME = ['a sparse', 'a auto', 'b sparse', 'b auto'];
  const CROP_ONLY = ['c sparse', 'c auto', 'd sparse', 'd auto'];

  /** A worker whose pass text names the image and layout it read. `wordFor` gives the one word of that pass. */
  function namingWorker(wordFor: (image: string, call: number) => string | null = () => 'AB1234') {
    let psm = '';
    const read: string[] = [];
    const worker = {
      setParameters: vi.fn(async (params: { tessedit_pageseg_mode: string }) => {
        psm = params.tessedit_pageseg_mode;
      }),
      recognize: vi.fn(async (png: Buffer) => {
        const name = `${png.toString()} ${psm === '11' ? 'sparse' : 'auto'}`;
        read.push(name);
        const text = wordFor(png.toString(), read.length);
        const words = text === null ? [] : [{ text, confidence: 5, bbox: { x0: 1, y0: 2, x1: 30, y1: 12 } }];
        return { data: { text: name, blocks: [{ paragraphs: [{ lines: [{ words }] }] }] } };
      }),
      terminate: vi.fn().mockResolvedValue(undefined),
    };
    createWorker.mockResolvedValue(worker);
    return { worker, read };
  }

  const run = async (refine: PreparedStickerImage['refine'], deadlineMs = 5_000) =>
    (await tesseractStickerEngine.readPasses({ ...image, refine }, { deadline: Date.now() + deadlineMs })).map((p) => p.text);

  it('gives the first full-frame pass to refine as the locator, with the size it read', async () => {
    namingWorker();
    const refine = vi.fn().mockResolvedValue(null);
    const deadline = Date.now() + 5_000;
    await tesseractStickerEngine.readPasses({ ...image, refine }, { deadline });
    expect(refine).toHaveBeenCalledTimes(1);
    expect(refine).toHaveBeenCalledWith(
      { words: [{ text: 'AB1234', confidence: 5, bbox: { x0: 1, y0: 2, x1: 30, y1: 12 } }], width: 1000, height: 750 },
      { deadline },
    );
  });

  it.each<[string, PreparedStickerImage['refine']]>([
    ['returns null', () => Promise.resolve(null)],
    ['returns no variants', () => Promise.resolve([])],
    ['rejects', () => Promise.reject(new Error('decode failed'))],
    [
      'throws',
      () => {
        throw new Error('decode failed');
      },
    ],
  ])('reads the full frame, reading the locator once, when refine %s', async (_, refine) => {
    const { read } = namingWorker();
    expect(await run(refine)).toEqual(FULL_FRAME);
    expect(read).toEqual(FULL_FRAME);
  });

  it('returns crop passes only, without the locator, when the crop succeeds', async () => {
    const { read, worker } = namingWorker();
    expect(await run(() => Promise.resolve(crop))).toEqual(CROP_ONLY);
    expect(read).toEqual(['a sparse', ...CROP_ONLY]);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['no word', null],
    ['only single characters', 'A'],
  ])('abandons a crop whose first two passes read %s, and restores the locator pass', async (_, cropWord) => {
    const { read } = namingWorker((name) => (name === 'c' || name === 'd' ? cropWord : 'AB1234'));
    // The locator is first and is not read again; no crop pass is returned.
    expect(await run(() => Promise.resolve(crop))).toEqual(FULL_FRAME);
    expect(read).toEqual(['a sparse', 'c sparse', 'c auto', 'a auto', 'b sparse', 'b auto']);
  });

  it.each([2, 3])('keeps the crop when one of its first two passes reads a word (call %i)', async (readableCall) => {
    // Call 1 is the locator, calls 2 and 3 are the first two crop passes.
    namingWorker((_, call) => (call === readableCall ? 'AB' : null));
    expect(await run(() => Promise.resolve(crop))).toEqual(CROP_ONLY);
  });

  it('falls back to the full frame when a crop pass fails', async () => {
    namingWorker((name) => {
      if (name === 'd') throw new Error('bad crop');
      return 'AB1234';
    });
    expect(await run(() => Promise.resolve(crop))).toEqual(FULL_FRAME);
  });

  it('returns only the locator at the deadline when refine hangs, and terminates the worker', async () => {
    const { worker } = namingWorker();
    const started = Date.now();
    expect(await run(() => new Promise(() => undefined), 100)).toEqual(['a sparse']);
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('does not surface a refine rejection that arrives after the deadline', async () => {
    const { read } = namingWorker();
    let rejectLate: (error: Error) => void = () => undefined;
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      await run(() => new Promise((_, reject) => { rejectLate = reject; }), 50);
      rejectLate(new Error('late'));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(unhandled).not.toHaveBeenCalled();
      expect(read).toEqual(['a sparse']);
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  // Call 1 is the locator; with no crop pass completed it is the whole result.
  it.each([
    [2, ['a sparse']],
    [3, ['c sparse']],
    [4, ['c sparse', 'c auto']],
    [5, ['c sparse', 'c auto', 'd sparse']],
  ])('returns completed passes of one kind only when recognition %i hangs past the deadline', async (hangingCall, expected) => {
    const { worker } = namingWorker();
    const recognize = worker.recognize.getMockImplementation()!;
    let calls = 0;
    worker.recognize.mockImplementation((png: Buffer) => (++calls === hangingCall ? new Promise(() => undefined) : recognize(png)));
    expect(await run(() => Promise.resolve(crop), 100)).toEqual(expected);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  describe('second locator when the first finds too few words', () => {
    const large = (name: string, binarized: boolean): StickerVariant => ({ ...variant(name, binarized), width: 1400, height: 1050 });
    const sized: PreparedStickerImage = { ...image, variants: [...image.variants, large('e', false), large('f', true)] };
    const ALL = [...FULL_FRAME, 'e sparse', 'e auto', 'f sparse', 'f auto'];
    // The naming worker's words have low confidence, so none of them qualifies.
    const read2 = async (refine: PreparedStickerImage['refine'], deadlineMs = 5_000) =>
      (await tesseractStickerEngine.readPasses({ ...sized, refine }, { deadline: Date.now() + deadlineMs })).map((p) => p.text);
    /** No crop from the first locator, `second` from the retry. */
    const onRetry = (second: () => Promise<LazyStickerVariant[] | null>) => vi.fn().mockResolvedValueOnce(null).mockImplementationOnce(second);

    it('crops from the larger plain pass, giving refine the size that pass read', async () => {
      const { read } = namingWorker();
      const refine = onRetry(() => Promise.resolve(crop));
      expect(await read2(refine)).toEqual(CROP_ONLY);
      expect(read).toEqual(['a sparse', 'e sparse', ...CROP_ONLY]);
      expect(refine).toHaveBeenCalledTimes(2);
      expect(refine.mock.calls[1][0]).toMatchObject({ width: 1400, height: 1050 });
    });

    it('reads every full-frame pass once, in the planned order, when there is still no crop', async () => {
      const { read } = namingWorker();
      expect(await read2(vi.fn().mockResolvedValue(null))).toEqual(ALL);
      expect(read).toHaveLength(ALL.length);
      expect(new Set(read)).toEqual(new Set(ALL));
    });

    it('restores the full frame without re-reading when the retry crop reads nothing', async () => {
      const { read } = namingWorker((name) => (name === 'c' || name === 'd' ? null : 'AB1234'));
      expect(await read2(onRetry(() => Promise.resolve(crop)))).toEqual(ALL);
      expect(read.filter((name) => name === 'e sparse')).toHaveLength(1);
    });

    it('does not retry when the first locator found enough words', async () => {
      const words = Array.from({ length: 3 }, () => ({ text: 'AB1234', confidence: 90, bbox: { x0: 1, y0: 2, x1: 30, y1: 12 } }));
      const worker = fakeWorker(() => Promise.resolve({ data: { text: '', blocks: [{ paragraphs: [{ lines: [{ words }] }] }] } }));
      createWorker.mockResolvedValue(worker);
      const refine = vi.fn().mockResolvedValue(null);
      await read2(refine);
      expect(refine).toHaveBeenCalledTimes(1);
      expect(worker.recognize).toHaveBeenCalledTimes(ALL.length);
    });

    it('keeps the retry pass when the deadline cuts the passes before its position', async () => {
      const { worker } = namingWorker();
      const recognize = worker.recognize.getMockImplementation()!;
      let calls = 0;
      // Call 1 is the locator, call 2 the retry; call 3 hangs.
      worker.recognize.mockImplementation((png: Buffer) => (++calls === 3 ? new Promise(() => undefined) : recognize(png)));
      expect(await read2(vi.fn().mockResolvedValue(null), 100)).toEqual(['a sparse', 'e sparse']);
      expect(worker.terminate).toHaveBeenCalledTimes(1);
    });

    it('returns both locator passes, in order, when the first crop pass after the retry hangs', async () => {
      const { worker, read } = namingWorker();
      const recognize = worker.recognize.getMockImplementation()!;
      let calls = 0;
      // Calls 1 and 2 are the locators; call 3 is the first crop pass.
      worker.recognize.mockImplementation((png: Buffer) => (++calls === 3 ? new Promise(() => undefined) : recognize(png)));
      expect(await read2(onRetry(() => Promise.resolve(crop)), 100)).toEqual(['a sparse', 'e sparse']);
      expect(read).toEqual(['a sparse', 'e sparse']);
      expect(worker.terminate).toHaveBeenCalledTimes(1);
    });

    it('returns both locator passes at the deadline when the retry refine hangs', async () => {
      const { worker } = namingWorker();
      expect(await read2(onRetry(() => new Promise(() => undefined)), 100)).toEqual(['a sparse', 'e sparse']);
      expect(worker.terminate).toHaveBeenCalledTimes(1);
    });
  });
});

describe('tesseractStickerEngine table-line fallback', () => {
  const NORMAL = ['a sparse', 'a auto', 'b sparse', 'b auto'];
  const cleaned = variant('t', true);

  /** Each pass is named after the image and layout; `modelOn` images also read "Model AB1234". */
  function worker(modelOn: string[] = []) {
    let psm = '';
    const fake = {
      setParameters: vi.fn(async (params: { tessedit_pageseg_mode: string }) => {
        psm = params.tessedit_pageseg_mode;
      }),
      recognize: vi.fn(async (png: Buffer) => {
        const words = modelOn.includes(png.toString())
          ? [
              { text: 'Model', confidence: 90, bbox: { x0: 0, y0: 0, x1: 50, y1: 20 } },
              { text: 'AB1234', confidence: 90, bbox: { x0: 60, y0: 0, x1: 120, y1: 20 } },
            ]
          : [];
        return {
          data: { text: `${png.toString()} ${psm === '11' ? 'sparse' : 'auto'}`, blocks: [{ paragraphs: [{ lines: [{ words }] }] }] },
        };
      }),
      terminate: vi.fn().mockResolvedValue(undefined),
    };
    createWorker.mockResolvedValue(fake);
    return fake;
  }

  const run = (removeTableLines: PreparedStickerImage['removeTableLines'], deadlineMs = 10_000) =>
    tesseractStickerEngine.readPasses({ ...image, removeTableLines }, { deadline: Date.now() + deadlineMs });

  it('appends exactly two marked passes when normal OCR read no model', async () => {
    worker();
    const passes = await run(() => Promise.resolve(cleaned));
    expect(passes.map((p) => [p.text, p.tableFallback ?? false])).toEqual([
      ...NORMAL.map((text) => [text, false]),
      ['t sparse', true],
      ['t auto', true],
    ]);
  });

  it.each(['a', 'b'])('does not run when a normal pass of image %s read a model', async (readable) => {
    worker([readable]);
    const removeTableLines = vi.fn().mockResolvedValue(cleaned);
    expect((await run(removeTableLines)).map((p) => p.text)).toEqual(NORMAL);
    expect(removeTableLines).not.toHaveBeenCalled();
  });

  it('does not start with too little time left', async () => {
    worker();
    const removeTableLines = vi.fn().mockResolvedValue(cleaned);
    expect((await run(removeTableLines, TABLE_FALLBACK_MIN_MS - 100)).map((p) => p.text)).toEqual(NORMAL);
    expect(removeTableLines).not.toHaveBeenCalled();
  });

  it.each<[string, PreparedStickerImage['removeTableLines']]>([
    ['finds no table', () => Promise.resolve(null)],
    ['rejects', () => Promise.reject(new Error('bad image'))],
    [
      'throws',
      () => {
        throw new Error('bad image');
      },
    ],
  ])('returns the normal passes when line removal %s', async (_, removeTableLines) => {
    worker();
    expect((await run(removeTableLines)).map((p) => p.text)).toEqual(NORMAL);
  });

  it('keeps the normal passes when a fallback recognition fails', async () => {
    const fake = worker();
    const recognize = fake.recognize.getMockImplementation()!;
    fake.recognize.mockImplementation(async (png: Buffer) => {
      if (png.toString() === 't') throw new Error('bad image');
      return recognize(png);
    });
    expect((await run(() => Promise.resolve(cleaned))).map((p) => p.text)).toEqual(NORMAL);
  });

  it.each<[string, PreparedStickerImage['removeTableLines'], number]>([
    ['line removal', () => new Promise(() => undefined), 0],
    ['a fallback recognition', () => Promise.resolve(cleaned), NORMAL.length + 1],
  ])('stops at the deadline when %s hangs', async (_, removeTableLines, hangingCall) => {
    const fake = worker();
    const recognize = fake.recognize.getMockImplementation()!;
    let calls = 0;
    fake.recognize.mockImplementation((png: Buffer) => (++calls === hangingCall ? new Promise(() => undefined) : recognize(png)));
    const started = Date.now();
    const passes = await run(removeTableLines, TABLE_FALLBACK_MIN_MS + 100);
    expect(passes.map((p) => p.text)).toEqual(NORMAL);
    expect(Date.now() - started).toBeLessThan(TABLE_FALLBACK_MIN_MS + 1_000);
    expect(fake.terminate).toHaveBeenCalledTimes(1);
  });
});

describe('table-line removal and the crop slot (real sharp)', () => {
  /** A ruled page, so line removal has a table to work on. */
  async function ruledPhoto(dir: string): Promise<string> {
    const rules = Array.from({ length: 5 }, (_, i) => `<rect x="100" y="${200 + i * 120}" width="1000" height="5"/>`).join('');
    const file = join(dir, 'ruled.png');
    await sharp(Buffer.from(`<svg width="1200" height="900"><rect width="1200" height="900" fill="#fff"/>${rules}</svg>`))
      .png()
      .toFile(file);
    return file;
  }

  it('is refused to a second scan until the first releases the slot', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fixit-sticker-table-'));
    const file = await ruledPhoto(dir);
    const first = await prepareStickerImage(file);
    const second = await prepareStickerImage(file);
    const budget = () => ({ deadline: Date.now() + 10_000 });
    try {
      await expect(first.removeTableLines!(budget())).resolves.toMatchObject({ binarized: true });
      await expect(second.removeTableLines!(budget())).resolves.toBeNull();
      await first.release!();
      await expect(second.removeTableLines!(budget())).resolves.not.toBeNull();
    } finally {
      await Promise.all([first.release!(), second.release!()]);
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('frees the slot at once when there is no table', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fixit-sticker-table-'));
    const plain = join(dir, 'plain.png');
    await sharp({ create: { width: 800, height: 600, channels: 3, background: '#ffffff' } }).png().toFile(plain);
    const first = await prepareStickerImage(plain);
    const second = await prepareStickerImage(await ruledPhoto(dir));
    const budget = { deadline: Date.now() + 10_000 };
    try {
      await expect(first.removeTableLines!(budget)).resolves.toBeNull();
      await expect(second.removeTableLines!(budget)).resolves.not.toBeNull();
    } finally {
      await Promise.all([first.release!(), second.release!()]);
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('two scans that both want to crop (real sharp)', () => {
  it('crops one and gives the other its normal full-frame passes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fixit-sticker-slot-'));
    const file = join(dir, 'distant.jpg');
    await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#ffffff' } }).jpeg().toFile(file);
    // Every pass reads three small words, so both scans plan the same crop.
    const words = [0, 20, 40].map((dy) => ({ text: 'AB12', confidence: 90, bbox: { x0: 650, y0: 150 + dy, x1: 750, y1: 160 + dy } }));
    createWorker.mockImplementation(async () =>
      fakeWorker(async () => ({ data: { text: '', blocks: [{ paragraphs: [{ lines: [{ words }] }] }] } })),
    );
    const images = [await prepareStickerImage(file), await prepareStickerImage(file)];
    const refined = images.map((prepared) => vi.spyOn(prepared, 'refine'));
    try {
      const budget = { deadline: Date.now() + 10_000 };
      const results = await Promise.all(images.map((prepared) => tesseractStickerEngine.readPasses(prepared, budget)));
      const crops = await Promise.all(refined.map((spy) => spy.mock.results[0].value as Promise<LazyStickerVariant[] | null>));
      expect(crops.filter(Boolean)).toHaveLength(1);
      // Both finish with a complete set of eight passes.
      expect(results.map((passes) => passes.length)).toEqual([8, 8]);
    } finally {
      await Promise.all(images.map((prepared) => prepared.release!()));
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('tesseractStickerEngine lazy crop variants', () => {
  /** A worker and crop builders that log, in order, every variant built and every image read. */
  function logged(options: { wordOnCrop?: string | null; onRead?: (name: string) => void } = {}) {
    const { wordOnCrop = 'AB1234', onRead } = options;
    const events: string[] = [];
    let psm = '';
    const worker = {
      setParameters: vi.fn(async (params: { tessedit_pageseg_mode: string }) => {
        psm = params.tessedit_pageseg_mode;
      }),
      recognize: vi.fn(async (png: Buffer) => {
        const name = `${png.toString()} ${psm === '11' ? 'sparse' : 'auto'}`;
        events.push(`read ${name}`);
        onRead?.(name);
        const text = png.toString() === 'a' ? 'AB1234' : wordOnCrop;
        const words = text === null ? [] : [{ text, confidence: 5, bbox: { x0: 1, y0: 2, x1: 30, y1: 12 } }];
        return { data: { text: name, blocks: [{ paragraphs: [{ lines: [{ words }] }] }] } };
      }),
      terminate: vi.fn().mockResolvedValue(undefined),
    };
    createWorker.mockResolvedValue(worker);
    const builder = (name: string, binarized: boolean) =>
      vi.fn<LazyStickerVariant>(async () => {
        events.push(`build ${name}`);
        return variant(name, binarized);
      });
    return { worker, events, builders: [builder('c', false), builder('d', true), builder('e', false), builder('f', true)] };
  }

  const read = async (crop: LazyStickerVariant[], deadline = Date.now() + 10_000) =>
    (await tesseractStickerEngine.readPasses({ ...image, refine: () => Promise.resolve(crop) }, { deadline })).map((p) => p.text);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A clock that moves only when told to. */
  function frozenClock() {
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    return { deadline: now + 10_000, expire: () => (now += 20_000) };
  }

  it('builds each variant once, in order, immediately before its two passes', async () => {
    const { events, builders } = logged();
    await read(builders);
    expect(events).toEqual([
      'read a sparse',
      ...['c', 'd', 'e', 'f'].flatMap((name) => [`build ${name}`, `read ${name} sparse`, `read ${name} auto`]),
    ]);
    for (const build of builders) expect(build).toHaveBeenCalledTimes(1);
  });

  it('builds no further variant for a crop that is abandoned', async () => {
    const { builders } = logged({ wordOnCrop: null });
    expect(await read(builders)).toEqual(['a sparse', 'a auto', 'b sparse', 'b auto']);
    expect(builders.map((build) => build.mock.calls.length)).toEqual([1, 0, 0, 0]);
  });

  it.each([
    ['c sparse', ['c sparse'], [1, 0, 0, 0]],
    ['c auto', ['c sparse', 'c auto'], [1, 0, 0, 0]],
    ['d auto', ['c sparse', 'c auto', 'd sparse', 'd auto'], [1, 1, 0, 0]],
  ])('builds nothing more once the deadline passes during pass %s', async (last, expected, built) => {
    const clock = frozenClock();
    const { builders, worker } = logged({ onRead: (name) => name === last && clock.expire() });
    expect(await read(builders, clock.deadline)).toEqual(expected);
    expect(builders.map((build) => build.mock.calls.length)).toEqual(built);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('builds no variant when the deadline passes during the locator pass', async () => {
    const clock = frozenClock();
    const { builders } = logged({ onRead: clock.expire });
    expect(await read(builders, clock.deadline)).toEqual(['a sparse']);
    for (const build of builders) expect(build).not.toHaveBeenCalled();
  });

  it('returns the locator when the deadline passes while the first variant is built', async () => {
    const clock = frozenClock();
    const { builders, worker } = logged();
    builders[0].mockImplementation(async () => {
      clock.expire();
      return variant('c', false);
    });
    expect(await read(builders, clock.deadline)).toEqual(['a sparse']);
    expect(worker.recognize).toHaveBeenCalledTimes(1);
  });

  it.each<[string, LazyStickerVariant]>([
    ['returns null', () => Promise.resolve(null)],
    ['never finishes', () => new Promise(() => undefined)],
  ])('returns the locator, and terminates the worker, when building the first variant %s', async (_, first) => {
    const { builders, worker } = logged();
    expect(await read([first, ...builders.slice(1)], Date.now() + 100)).toEqual(['a sparse']);
    expect(worker.recognize).toHaveBeenCalledTimes(1);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('keeps the completed crop passes when a later variant is null', async () => {
    const { builders } = logged();
    expect(await read([builders[0], () => Promise.resolve(null)])).toEqual(['c sparse', 'c auto']);
  });

  it.each<[string, LazyStickerVariant]>([
    ['rejects', () => Promise.reject(new Error('sharp failed'))],
    [
      'throws',
      () => {
        throw new Error('sharp failed');
      },
    ],
  ])('falls back to the full frame when building a later variant %s', async (_, broken) => {
    const { builders, worker } = logged();
    expect(await read([builders[0], broken])).toEqual(['a sparse', 'a auto', 'b sparse', 'b auto']);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });
});

describe('locator-only results are never confirmed', () => {
  const box = (x0: number, x1: number) => ({ x0, y0: 0, x1, y1: 20 });
  const sticker = {
    data: {
      text: 'GE\nModel AB1234',
      blocks: [
        {
          paragraphs: [
            {
              lines: [
                {
                  words: [
                    { text: 'Model', confidence: 10, bbox: box(0, 50) },
                    { text: 'AB1234', confidence: 10, bbox: box(60, 120) },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  };
  const large = (name: string): StickerVariant => ({ ...variant(name, false), width: 1400, height: 1050 });

  /** Every locator pass reads "GE" and a model; the first crop pass never finishes. */
  async function interrupted(locators: 1 | 2) {
    let calls = 0;
    createWorker.mockResolvedValue(fakeWorker(() => (++calls <= locators ? Promise.resolve(sticker) : new Promise(() => undefined))));
    const cropped = [lazy(variant('c', false))];
    const refine = vi.fn().mockResolvedValue(cropped);
    if (locators === 2) refine.mockResolvedValueOnce(null);
    const removeTableLines = vi.fn();
    const passes = await tesseractStickerEngine.readPasses(
      { ...image, variants: [...image.variants, large('e')], refine, removeTableLines },
      { deadline: Date.now() + 100 },
    );
    expect(removeTableLines).not.toHaveBeenCalled();
    return passes;
  }

  it.each([1, 2] as const)('offers the readings of %i locator pass(es) as suggestions only', async (locators) => {
    const passes = await interrupted(locators);
    expect(passes).toHaveLength(locators);
    const result = extractStickerData(passes, { lowResolution: false });
    expect(result.brand).toEqual({ value: null, status: 'UNCERTAIN', candidates: ['GE'] });
    expect(result.modelNumber).toEqual({ value: null, status: 'UNCERTAIN', candidates: ['AB1234'] });
    expect(result.message).not.toBeNull();
  });
});
