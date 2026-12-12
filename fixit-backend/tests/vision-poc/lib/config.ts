import { fileURLToPath } from 'node:url';

export const MODEL_ID = 'qwen/qwen3.8-27b';
export const BASE_URL = 'https://api.groq.com';
export const TIMEOUT_MS = 30_000;

export const COOLDOWN_MS = 120_000;
/** One request: 2048 image tokens, the prompt and schema, and the output cap. */
export const MIN_REMAINING_TOKENS = 4_000;

/**
 * Every authorized request, one per fixture, in send order. The first two were
 * authorized and sent first; the other seven were authorized on 2026-12-12.
 */
export const LIVE_FIXTURES = [
  'image (1).png',
  'images (4).png',
  'unreadable-noise.png',
  'unreadable-blur.png',
  'images (3).png',
  'image (2).png',
  'image (3).png',
  'image (4).png',
  'samsung-rt21m6215sg.png',
] as const;
export const MAX_REQUESTS = LIVE_FIXTURES.length;

// Groq model page, read 2026-12-12. Estimates only; the invoice is authoritative.
export const INPUT_USD_PER_MILLION = 0.8;
export const OUTPUT_USD_PER_MILLION = 4;
export const IMAGE_TOKENS = 2_048;

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
export const FIXTURE_DIR = path('../../ocr-real/fixtures/');
export const RESULTS_DIR = path('../results/');
export const EXPECTED_FILE = path('../expected.json');
