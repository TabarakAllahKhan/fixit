// REAL Tesseract OCR on local sticker photos (no mocks). Run with
// `npm run test:ocr-real`. Missing fixture images are skipped, not failed.
//
// What is asserted is safety, not recall: a DETECTED field must equal the
// printed value, and the printed value must be offered (as the value or a
// candidate). Unreadable photos must produce no DETECTED field and a message.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { RETAKE_MESSAGE } from '../../src/services/sticker-extraction.js';
import { scanSticker } from '../../src/services/sticker-scan.service.js';
import type { StickerField } from '../../src/types/ocr.dto.js';

interface Fixture {
  file: string;
  kind: 'readable' | 'unreadable';
  brand: string | null;
  modelNumber: string | null;
}

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const { fixtures } = JSON.parse(readFileSync(join(fixturesDir, 'manifest.json'), 'utf8')) as { fixtures: Fixture[] };

function expectSafeField(field: StickerField, expected: string): void {
  if (field.status === 'DETECTED') expect(field.value).toBe(expected);
  expect(field.candidates).toContain(expected);
}

describe('real Tesseract sticker OCR', () => {
  for (const fixture of fixtures) {
    const path = join(fixturesDir, fixture.file);
    it.skipIf(!existsSync(path))(`${fixture.file} (${fixture.kind})`, async () => {
      const result = await scanSticker(path);
      console.log(`[real OCR] ${fixture.file}: ${JSON.stringify(result)}`);

      if (fixture.kind === 'readable') {
        if (fixture.brand) expectSafeField(result.brand, fixture.brand);
        if (fixture.modelNumber) expectSafeField(result.modelNumber, fixture.modelNumber);
        return;
      }
      expect(result.brand.status).not.toBe('DETECTED');
      expect(result.modelNumber.status).not.toBe('DETECTED');
      expect(result.message).not.toBeNull();
      if (result.brand.status === 'NOT_FOUND' && result.modelNumber.status === 'NOT_FOUND') {
        expect(result.message).toBe(RETAKE_MESSAGE);
      }
    });
  }
});
