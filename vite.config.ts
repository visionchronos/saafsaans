import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Hosts allowed to reach the dev server. Populated from the environment so no
// machine-specific hostname is committed; unset means Vite's default behaviour.
const previewHosts = (process.env.VITE_PREVIEW_HOSTS ?? '')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean);

export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: previewHosts,
    // The chat proxy runs separately (npm run server); the browser only ever
    // talks to same-origin /api paths.
    proxy: {
      '/api': process.env.VITE_API_ORIGIN ?? 'http://127.0.0.1:8787',
    },
  },
  build: {
    target: 'es2020',
    sourcemap: false,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.mjs'],
    restoreMocks: true,
  },
});
