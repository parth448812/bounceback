import { bench, describe } from 'vitest';
import { scenario } from '../support/index';
import { perfRun } from './fixtures';

describe('PRF benchmarks (pnpm bench)', () => {
  const { run, reset } = perfRun();
  let n = 0;
  bench('PRF-01 tick() with 300 balls and 56 blocks', () => {
    if (n++ % 20 === 0) reset();
    run.tick();
  });

  const preview = scenario({ rows: ['S5 . S3 . S9 . S1', '. S2 . . . S4 .', '. . . S7 . . .'] });
  bench('PRF-02 aimPreview(long)', () => {
    preview.aimPreview({ x: 0.3, y: -1 }, 'long');
  });
});
