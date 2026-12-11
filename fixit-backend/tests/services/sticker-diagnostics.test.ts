// TEMPORARY, alongside src/services/sticker-diagnostics.ts.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import type { FallbackReport } from '../../src/services/sticker-diagnostics.js';
import type { OcrPass } from '../../src/services/sticker-extraction.js';
import {
  prepareStickerImage,
  scanSticker,
  TABLE_FALLBACK_MIN_MS,
  tesseractStickerEngine,
  type PreparedStickerImage,
  type StickerOcrEngine,
} from '../../src/services/sticker-scan.service.js';

const createWorker = vi.hoisted(() => vi.fn());
vi.mock('tesseract.js', () => ({
  default: { createWorker, OEM: { LSTM_ONLY: 1 }, PSM: { SPARSE_TEXT: '11', AUTO: '3' } },
}));

const word = (text: string, x0: number) => ({ text, confidence: 90, bbox: { x0, y0: 0, x1: x0 + 50, y1: 20 } });
const variant = (name: string) => ({ png: Buffer.from(name), binarized: false, width: 100, height: 100 });

describe('fallback outcome reported by the engine', () => {
  const image: PreparedStickerImage = { variants: [variant('n')], originalLongEdge: 100 };

  function worker(words: ReturnType<typeof word>[] = []) {
    createWorker.mockResolvedValue({
      setParameters: vi.fn().mockResolvedValue(undefined),
      recognize: vi.fn().mockResolvedValue({ data: { text: '', blocks: [{ paragraphs: [{ lines: [{ words }] }] }] } }),
      terminate: vi.fn().mockResolvedValue(undefined),
    });
  }

  async function report(removeTableLines: PreparedStickerImage['removeTableLines'], deadlineMs = 10_000) {
    const reports: FallbackReport[] = [];
    await tesseractStickerEngine.readPasses(
      { ...image, removeTableLines },
      { deadline: Date.now() + deadlineMs, onFallback: (r) => reports.push(r) },
    );
    expect(reports).toHaveLength(1);
    return reports[0];
  }

  it.each<[string, PreparedStickerImage['removeTableLines'], boolean | null]>([
    ['ran', () => Promise.resolve(variant('t')), true],
    ['no_table', () => Promise.resolve(null), false],
    [
      'slot_busy',
      ({ onSlotBusy }) => {
        onSlotBusy?.();
        return Promise.resolve(null);
      },
      null,
    ],
    ['error', () => Promise.reject(new Error('bad image')), null],
  ])('is %s', async (outcome, removeTableLines, tableDetected) => {
    worker();
    expect(await report(removeTableLines)).toMatchObject({ outcome, tableDetected });
  });

  it('is skipped_time with too little time left', async () => {
    worker();
    const result = await report(() => Promise.resolve(variant('t')), TABLE_FALLBACK_MIN_MS - 100);
    expect(result.outcome).toBe('skipped_time');
    expect(result.msLeft).toBeLessThan(TABLE_FALLBACK_MIN_MS);
  });

  it('is skipped_normal_model when a normal pass read a model', async () => {
    worker([word('Model', 0), word('AB1234', 60)]);
    expect((await report(() => Promise.resolve(variant('t')))).outcome).toBe('skipped_normal_model');
  });
});

describe('scan log line', () => {
  let dir: string;
  let photo: string;
  const originalEnv = env.NODE_ENV;
  const log = vi.spyOn(console, 'log');

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'fixit-sticker-diagnostic-'));
    const rules = Array.from({ length: 5 }, (_, i) => `<rect x="50" y="${100 + i * 80}" width="500" height="4"/>`).join('');
    photo = join(dir, 'ruled.png');
    await sharp(Buffer.from(`<svg width="600" height="500"><rect width="600" height="500" fill="#fff"/>${rules}</svg>`))
      .png()
      .toFile(photo);
  });
  afterAll(async () => {
    log.mockRestore();
    await rm(dir, { recursive: true, force: true });
  });
  beforeEach(() => {
    env.NODE_ENV = 'development';
    log.mockReset().mockImplementation(() => undefined);
  });
  afterEach(() => {
    env.NODE_ENV = originalEnv;
  });

  const lines = () =>
    log.mock.calls.filter(([tag]) => tag === '[ocr-sticker:scan]').map(([, json]) => JSON.parse(json as string));

  const tablePass: OcrPass = {
    text: 'DAWLANCE Model SECRETTEXT ZX-9000(04)',
    words: [word('Model', 0), word('ZX-9000(04)', 60), word('SECRETTEXT', 200)],
    profile: { layout: 'sparse', binarized: true },
    tableFallback: true,
  };
  const engine: StickerOcrEngine = {
    async readPasses(_, { onFallback }) {
      onFallback?.({ outcome: 'ran', msLeft: 7100, tableDetected: true });
      return [tablePass];
    },
  };

  it('holds metadata only', async () => {
    await scanSticker(photo, engine);
    expect(lines()).toEqual([
      {
        scanId: expect.stringMatching(/^[0-9a-f]{8}$/),
        longEdge: 600,
        fallback: 'ran',
        msLeft: 7100,
        tableDetected: true,
        fallbackPasses: [{ layout: 'sparse', brandKeys: ['dawlance'], modelLabelSeen: true, modelShapedWords: 1, modelsAccepted: 1 }],
        brandStatus: 'NOT_FOUND',
        modelStatus: 'UNCERTAIN',
      },
    ]);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/SECRETTEXT|ZX-9000|ruled\.png/);
  });

  it('is written once per scan, each with its own id', async () => {
    await Promise.all([scanSticker(photo, engine), scanSticker(photo, engine)]);
    const ids = lines().map((line) => line.scanId);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  it('is still written when OCR fails', async () => {
    const failing: StickerOcrEngine = { readPasses: () => Promise.reject(new Error('engine down')) };
    await expect(scanSticker(photo, failing)).rejects.toThrow('engine down');
    expect(lines()).toMatchObject([{ fallback: 'error', brandStatus: null, modelStatus: null }]);
  });

  it.each(['production', 'test'] as const)('is not written in %s', async (mode) => {
    env.NODE_ENV = mode;
    await scanSticker(photo, engine);
    expect(lines()).toEqual([]);
  });

  it('can tell a busy crop slot from a missing table', async () => {
    const [first, second] = [await prepareStickerImage(photo), await prepareStickerImage(photo)];
    const onSlotBusy = vi.fn();
    const budget = () => ({ deadline: Date.now() + 10_000, onSlotBusy });
    try {
      await expect(first.removeTableLines!(budget())).resolves.not.toBeNull();
      expect(onSlotBusy).not.toHaveBeenCalled();
      await expect(second.removeTableLines!(budget())).resolves.toBeNull();
      expect(onSlotBusy).toHaveBeenCalledTimes(1);
    } finally {
      await Promise.all([first.release!(), second.release!()]);
    }
  });
});
