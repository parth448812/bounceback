// Performance budgets (Test Plan §4.25, NFR-02). Measured in a plain Node child process (the
// shipped code runs bundled, without Vitest's module runner), with --expose-gc for PRF-03.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

interface PerfResult {
  tickMedianMs: number;
  aliveBalls: number;
  blocks: number;
  pieces: number;
  previewMedianMs: number;
  heapGrowthBytes: number;
  gcExposed: boolean;
}

const root = fileURLToPath(new URL('../../', import.meta.url));
let perf: PerfResult;

beforeAll(() => {
  const out = execFileSync(
    process.execPath,
    ['--expose-gc', '--import', 'tsx', 'tools/perf.ts', '--json'],
    { cwd: root, encoding: 'utf8' },
  );
  perf = JSON.parse(out.trim().split('\n').pop() ?? '{}') as PerfResult;
}, 120_000);

describe('performance budgets', () => {
  it('PRF-01 tick() with 300 balls, a full block field and 9 pieces: median ≤ 0.6 ms', () => {
    expect(perf.aliveBalls).toBeGreaterThan(250);
    expect(perf.pieces).toBe(9);
    expect(perf.blocks).toBe(47);
    expect(perf.tickMedianMs).toBeLessThanOrEqual(0.6);
  });

  it('PRF-02 aimPreview median ≤ 0.2 ms', () => {
    expect(perf.previewMedianMs).toBeLessThanOrEqual(0.2);
  });

  it('PRF-03 heap growth < 1 MB over 10 000 ticks after warm-up', () => {
    expect(perf.gcExposed).toBe(true);
    expect(perf.heapGrowthBytes).toBeLessThan(1024 * 1024);
  });
});
