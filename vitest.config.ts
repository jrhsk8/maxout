/** Runs every test in the repo together. */

import os from 'node:os';

import { defineConfig } from 'vitest/config';

// Fork count scales to the machine instead of a fixed cap: the suite is wide and fork-starved runs
// serialize it.
const maxForks = process.env.VITEST_MAX_FORKS
  ? Number(process.env.VITEST_MAX_FORKS)
  : Math.max(2, Math.min(os.availableParallelism(), Math.floor(os.totalmem() / 2 ** 31)));

export default defineConfig({
  test: {
    include: ['packages/**/*.test.ts', 'apps/**/*.test.{ts,tsx}', 'generator/**/*.test.ts'],
    // WebSocket polyfill for supabase-js on Node < 22 (live suites): one seam for every test
    // process; see scripts/vitest-setup.mjs.
    setupFiles: ['./scripts/vitest-setup.mjs'],
    pool: 'forks',
    poolOptions: {
      forks: { execArgv: ['--no-concurrent-recompilation'], maxForks, minForks: 1 },
    },
  },
});
