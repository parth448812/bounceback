import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { scenario } from '../support/index';
import { medianMs, perfRun } from './fixtures';

const now = (): number => performance.now();

describe('performance budgets (Test Plan §4.25, NFR-02)', () => {
  it('PRF-01 tick() with 300 balls and a full block field: median ≤ 0.6 ms', () => {
    const { run, reset } = perfRun();
    for (let i = 0; i < 200; i++) {
      if (i % 20 === 0) reset();
      run.tick();
    }
    let n = 0;
    const median = medianMs(400, () => {
      if (n++ % 20 === 0) reset();
      run.tick();
    }, now);
    expect(run.state.balls.filter((b) => b.alive).length).toBeGreaterThan(250);
    expect(median).toBeLessThanOrEqual(0.6);
  });

  it('PRF-02 aimPreview median ≤ 0.2 ms', () => {
    const run = scenario({ rows: ['S5 . S3 . S9 . S1', '. S2 . . . S4 .', '. . . S7 . . .'] });
    for (let i = 0; i < 200; i++) run.aimPreview({ x: 0.3, y: -1 }, 'long');
    const median = medianMs(500, () => run.aimPreview({ x: 0.3, y: -1 }, 'long'), now);
    expect(median).toBeLessThanOrEqual(0.2);
  });

  it('PRF-03 heap growth < 1 MB over 10 000 ticks after warm-up', () => {
    const { run, reset } = perfRun();
    const gc = (globalThis as { gc?: () => void }).gc;
    for (let i = 0; i < 2000; i++) {
      if (i % 20 === 0) reset();
      run.tick();
    }
    gc?.();
    const before = process.memoryUsage().heapUsed;
    for (let i = 0; i < 10_000; i++) {
      if (i % 20 === 0) reset();
      run.tick();
    }
    gc?.();
    const growth = process.memoryUsage().heapUsed - before;
    expect(growth).toBeLessThan(1024 * 1024);
  });
});
