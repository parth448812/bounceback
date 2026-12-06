// PRF-01..03 measurements in plain Node (NFR-02: "median in Node on CI"). Vitest's module runner
// adds per-call overhead that the shipped bundle doesn't have, so budgets are measured here.
// Usage: node --expose-gc --import tsx tools/perf.ts [--json]
import { performance } from 'node:perf_hooks';
import { medianMs, perfRun } from '../tests/bench/fixtures.ts';
import { scenario } from '../tests/support/index.ts';

const now = (): number => performance.now();

function tickMedian(): { ms: number; alive: number; blocks: number; pieces: number } {
  const { run, reset, step } = perfRun();
  for (let i = 0; i < 3000; i++) {
    if (i % 20 === 0) reset();
    step();
  }
  const ms =
    medianMs(
      300,
      () => {
        reset();
        for (let i = 0; i < 19; i++) step();
      },
      now,
    ) / 19;
  const g = run.state.grid;
  return {
    ms,
    alive: run.state.balls.filter((b) => b.alive).length,
    blocks: g.filter((c) => c.kind === 'block').length,
    pieces: g.filter((c) => c.kind === 'piece').length,
  };
}

function previewMedian(): number {
  const run = scenario({
    rows: ['S5 . S3 . S9 . S1 . S6', '. S2 . . . S4 . S8 .', '. . . S7 . . . . .'],
  });
  for (let i = 0; i < 3000; i++) run.aimPreview({ x: 0.3, y: -1 }, 'long');
  return medianMs(1000, () => run.aimPreview({ x: 0.3, y: -1 }, 'long'), now);
}

function heapGrowth(): { bytes: number; gc: boolean } {
  const { reset, step } = perfRun();
  const gc = (globalThis as { gc?: () => void }).gc;
  for (let i = 0; i < 2000; i++) {
    if (i % 20 === 0) reset();
    step();
  }
  gc?.();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < 10_000; i++) {
    if (i % 20 === 0) reset();
    step();
  }
  gc?.();
  return { bytes: process.memoryUsage().heapUsed - before, gc: gc !== undefined };
}

const tick = tickMedian();
const result = {
  tickMedianMs: tick.ms,
  aliveBalls: tick.alive,
  blocks: tick.blocks,
  pieces: tick.pieces,
  previewMedianMs: previewMedian(),
  heapGrowthBytes: heapGrowth().bytes,
  gcExposed: typeof (globalThis as { gc?: unknown }).gc === 'function',
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(result));
} else {
  console.log(
    `PRF-01 tick() median: ${result.tickMedianMs.toFixed(4)} ms (${result.aliveBalls} balls, ${result.blocks} blocks, ${result.pieces} pieces)`,
  );
  console.log(`PRF-02 aimPreview median: ${result.previewMedianMs.toFixed(4)} ms`);
  console.log(
    `PRF-03 heap growth over 10 000 ticks: ${(result.heapGrowthBytes / 1024).toFixed(1)} KB`,
  );
}
