import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIXTURE_DIR, LIVE_FIXTURES } from './lib/config.js';
import { prepareImage, sha256 } from './lib/image.js';
import { listImages, loadInventory } from './lib/report.js';

const inventory = await loadInventory();
// The images are git-ignored: file checks are skipped, visibly, where they are absent.
const present = inventory.every((fixture) => existsSync(join(FIXTURE_DIR, fixture.file)));

describe('fixture inventory', () => {
  it('records nine images of seven physical stickers', () => {
    expect(inventory).toHaveLength(9);
    expect(new Set(inventory.flatMap((f) => (f.sticker ? [f.sticker] : []))).size).toBe(7);
    expect(new Set(inventory.map((f) => f.file)).size).toBe(9);
  });

  it('has ground truth and a source for every labelled fixture', () => {
    const labelled = inventory.filter((f) => f.brand !== null || f.modelNumber !== null);
    expect(labelled).toHaveLength(7);
    for (const fixture of labelled) {
      expect(fixture.brand).toBeTruthy();
      expect(fixture.modelNumber).toBeTruthy();
      expect(fixture.source).toBeTruthy();
    }
  });

  it('marks duplicates and derived images instead of counting them as samples', () => {
    expect(new Set(inventory.map((f) => f.sha256)).size).toBe(inventory.length);
    const samsung = inventory.filter((f) => f.sticker === 'samsung-rt21m6215sg');
    expect(samsung.map((f) => f.kind).sort()).toEqual(['derived', 'real']);
  });

  it('sends every fixture exactly once across the live requests', () => {
    expect([...LIVE_FIXTURES].sort()).toEqual(inventory.map((f) => f.file).sort());
  });

  it.skipIf(!present)('covers every image file and matches its hash', async () => {
    expect(await listImages()).toEqual(inventory.map((f) => f.file).sort());
    for (const fixture of inventory) {
      expect(sha256(await readFile(join(FIXTURE_DIR, fixture.file))), fixture.file).toBe(fixture.sha256);
    }
  });

  it.skipIf(!present)('prepares every image as metadata-free JPEG without changing the original', async () => {
    for (const fixture of inventory) {
      const file = join(FIXTURE_DIR, fixture.file);
      const image = await prepareImage(file);
      expect(image.dataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
      expect(Math.max(image.width, image.height)).toBeLessThanOrEqual(2400);
      expect(sha256(await readFile(file))).toBe(fixture.sha256);
    }
  });
});
