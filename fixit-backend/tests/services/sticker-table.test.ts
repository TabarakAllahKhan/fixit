// Table-line removal on small synthetic images. No Tesseract.
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  cleanTableImage,
  countTableRules,
  estimateSkew,
  inkMask,
  removeRules,
  type InkImage,
} from '../../src/services/sticker-table.js';

const SIZE = 600;

const blank = (): InkImage => ({ ink: new Uint8Array(SIZE * SIZE), width: SIZE, height: SIZE });
function fill(image: InkImage, x0: number, y0: number, w: number, h: number): InkImage {
  for (let y = y0; y < y0 + h; y++) image.ink.fill(1, y * image.width + x0, y * image.width + x0 + w);
  return image;
}
const at = (image: InkImage, x: number, y: number) => image.ink[y * image.width + x];

describe('removeRules', () => {
  it('erases long horizontal and vertical rules', () => {
    const image = fill(fill(blank(), 50, 100, 500, 3), 300, 50, 3, 400);
    const cleaned = removeRules(image);
    expect(cleaned.ink.reduce((sum, v) => sum + v, 0)).toBe(0);
  });

  it('keeps text-sized strokes, including a hyphen and a slash', () => {
    const image = fill(fill(blank(), 100, 200, 3, 18), 120, 209, 10, 2); // stem and hyphen
    for (let i = 0; i < 18; i++) fill(image, 160 - Math.round(i / 2), 200 + i, 3, 1); // slash
    expect(removeRules(image).ink).toEqual(image.ink);
  });

  it('keeps a character stroke where it crosses a rule', () => {
    const image = fill(fill(blank(), 50, 100, 500, 2), 200, 90, 3, 24);
    const cleaned = removeRules(image);
    expect(at(cleaned, 201, 100)).toBe(1); // the crossing stroke
    expect(at(cleaned, 201, 92)).toBe(1);
    expect(at(cleaned, 400, 100)).toBe(0); // the rule elsewhere
  });

  it('does not change its input', () => {
    const image = fill(blank(), 50, 100, 500, 3);
    const before = new Uint8Array(image.ink);
    removeRules(image);
    expect(image.ink).toEqual(before);
  });
});

describe('countTableRules', () => {
  it('counts separate long rules, not their thickness', () => {
    expect(countTableRules(fill(fill(blank(), 50, 100, 500, 4), 50, 200, 500, 4))).toBe(2);
  });

  it('ignores short strokes', () => {
    const image = blank();
    for (let x = 20; x < 560; x += 40) fill(image, x, 100, 30, 3);
    expect(countTableRules(image)).toBe(0);
  });
});

/** A label drawn as SVG: grey text-like blocks, optionally ruled and tilted. */
async function label({ rules, tilt = 0 }: { rules: number; tilt?: number }): Promise<Buffer> {
  const lines = Array.from({ length: rules }, (_, i) => `<rect x="150" y="${300 + i * 80}" width="700" height="4"/>`).join('');
  const words = Array.from({ length: 5 }, (_, row) =>
    Array.from({ length: 12 }, (_, i) => `<rect x="${170 + i * 40}" y="${330 + row * 80}" width="22" height="24"/>`).join(''),
  ).join('');
  const svg = `<svg width="1000" height="1000"><rect width="1000" height="1000" fill="#eee"/><g fill="#222" transform="rotate(${tilt} 500 500)">${lines}${words}</g></svg>`;
  return sharp(Buffer.from(svg)).grayscale().toColourspace('b-w').png().toBuffer();
}

async function inkOf(png: Buffer): Promise<InkImage> {
  const { data, info } = await sharp(png).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
  return inkMask(data, info.width, info.height);
}

describe('estimateSkew', () => {
  it.each([-6, -3, 0, 3, 6])('finds a tilt of %i degrees', async (tilt) => {
    expect(Math.abs((await estimateSkew(await inkOf(await label({ rules: 5, tilt })))) - tilt)).toBeLessThanOrEqual(0.5);
  });
});

describe('cleanTableImage', () => {
  const never = () => false;

  it.each([0, 5])('returns a ruled label without its rules (tilt %i degrees)', async (tilt) => {
    const cleaned = await cleanTableImage(await label({ rules: 5, tilt }), never);
    expect(cleaned).not.toBeNull();
    const image = await inkOf(cleaned!.png);
    expect(image).toMatchObject({ width: cleaned!.width, height: cleaned!.height });
    expect(countTableRules(image)).toBe(0);
    // The text blocks survive.
    expect(image.ink.reduce((sum, v) => sum + v, 0)).toBeGreaterThan(5_000);
  });

  it('declines a label without a table', async () => {
    await expect(cleanTableImage(await label({ rules: 0 }), never)).resolves.toBeNull();
  });

  it('stops between steps', async () => {
    const png = await label({ rules: 5 });
    await expect(cleanTableImage(png, () => true)).resolves.toBeNull();
    let checks = 0;
    await expect(cleanTableImage(png, () => ++checks > 2)).resolves.toBeNull();
  });
});
