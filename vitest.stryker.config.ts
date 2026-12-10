// Stryker mutation run (nightly, report only; Test Plan §2): the colocated unit tests of core and
// meta. Goldens, property sweeps and level replays are left out to keep the run near an hour, so
// the score is a lower bound.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/core/**/*.test.ts', 'src/meta/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['tests/setup/fast-check.ts'],
    testTimeout: 30_000,
  },
});
