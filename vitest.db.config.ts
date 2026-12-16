import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

// Database tests run the real SQL migrations in an in-process Postgres (PGlite).
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@shared': fileURLToPath(new URL('./supabase/functions/_shared', import.meta.url)),
    },
  },
  // PGlite takes 10-50 s to boot on a busy machine, and every file boots its own database — so be patient and don't boot seven at once.
  test: { include: ['tests/db/**/*.test.ts'], environment: 'node', testTimeout: 120000, hookTimeout: 300000, maxWorkers: 3 },
});
