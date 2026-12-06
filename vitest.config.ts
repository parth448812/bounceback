import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.ts', 'tools/**/*.test.ts'],
      benchmark: { include: ['src/**/*.bench.ts', 'tests/bench/**/*.bench.ts'] },
      environment: 'node',
      setupFiles: ['tests/setup/fast-check.ts'],
      // Property and golden tests take several seconds on shared CI runners.
      testTimeout: 30_000,
      coverage: {
        provider: 'v8',
        include: ['src/**/*.ts'],
        // main.ts and test hooks only run in the browser; E2E covers them.
        exclude: ['src/**/*.test.ts', 'src/**/*.bench.ts', 'src/main.ts', 'src/app/testHooks.ts'],
        reporter: ['text', 'html', 'json-summary'],
        // Test Plan §2 coverage gates.
        thresholds: {
          lines: 85,
          'src/core/**': { lines: 95, branches: 90 },
          'src/meta/**': { lines: 90 },
          'src/input/**': { lines: 90 },
        },
      },
    },
  }),
);
