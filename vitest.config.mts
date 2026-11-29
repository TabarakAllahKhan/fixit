import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

// Frontend unit tests cover pure TypeScript logic only (no React Native
// rendering). Modules under test must not import react-native at runtime.
export default defineConfig({
  // Never load .env files into the test process.
  envDir: false,
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    exclude: [...configDefaults.exclude, 'fixit-backend/**'],
  },
});
