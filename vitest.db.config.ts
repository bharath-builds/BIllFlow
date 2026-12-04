import { defineConfig } from 'vitest/config';

/** Live database checks against the Supabase project in .env.local: `npm run test:db`. */
export default defineConfig({
  test: { include: ['tests/db/**/*.dbtest.ts'], environment: 'node', testTimeout: 90_000, hookTimeout: 120_000 },
});
