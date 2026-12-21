import { defineConfig } from 'vite';

// The port is fixed because the backend allows browser origins by exact match
// (CORS_ALLOWED_ORIGINS).
export default defineConfig({
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
});
