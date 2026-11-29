import { defineConfig } from 'vitest/config';

// REAL Tesseract runs on local sticker photos (npm run test:ocr-real). Kept out
// of `npm test` because it is slow and depends on fixture images that are not
// committed. No network or external provider is involved.
export default defineConfig({
  envDir: false,
  test: {
    environment: 'node',
    include: ['tests/ocr-real/**/*.ocr-real.ts'],
    setupFiles: ['./tests/setup-env.ts'],
    testTimeout: 60_000,
  },
});
