// Deadline behaviour of the Tesseract sticker engine. tesseract.js is MOCKED
// so recognitions can hang on purpose; no real OCR runs here.
import { afterEach, describe, expect, it, vi } from 'vitest';

const { createWorker } = vi.hoisted(() => ({ createWorker: vi.fn() }));
vi.mock('tesseract.js', () => ({
  default: { createWorker, OEM: { LSTM_ONLY: 1 }, PSM: { SPARSE_TEXT: '11', AUTO: '3' } },
}));

import { tesseractStickerEngine, type PreparedStickerImage } from '../../src/services/sticker-scan.service.js';

const image: PreparedStickerImage = {
  variants: [
    { png: Buffer.from('a'), binarized: false },
    { png: Buffer.from('b'), binarized: true },
  ],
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
