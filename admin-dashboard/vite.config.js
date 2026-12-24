import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The port is fixed because the backend allows browser origins by exact match
// (CORS_ALLOWED_ORIGINS).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
});
