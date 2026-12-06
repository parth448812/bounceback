// `pnpm bench`: PRF-01/02 throughput numbers (budgets are asserted in perf.test.ts).
import { describe, test } from 'vitest';
import { scenario } from '../support/index';
import { perfRun } from './fixtures';

describe('PRF benchmarks', () => {
  test('PRF-01 tick() with 300 balls, 70 blocks and 9 pieces', async ({ bench }) => {
    const { reset, step } = perfRun();
    let n = 0;
    await bench('PRF-01 tick', () => {
      if (n++ % 20 === 0) reset();
      step();
    }).run();
  });

  test('PRF-02 aimPreview(long)', async ({ bench }) => {
    const run = scenario({
      rows: ['S5 . S3 . S9 . S1 . .', '. S2 . . . S4 . . .', '. . . S7 . . . . .'],
    });
    await bench('PRF-02 aimPreview', () => {
      run.aimPreview({ x: 0.3, y: -1 }, 'long');
    }).run();
  });
});
