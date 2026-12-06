import { defineConfig } from 'vitest/config';

/**
 * Checks against local AI services on this computer (Ollama, whisper.cpp):
 * `npm run test:live`. Each suite is skipped when its service is not running.
 */
export default defineConfig({
  test: { include: ['tests/live/**/*.livetest.ts'], environment: 'node', testTimeout: 900_000, hookTimeout: 300_000, fileParallelism: false },
});
