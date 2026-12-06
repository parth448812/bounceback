// BAL-01 (Test Plan §4.26): bot v1 plays Endless seeds and reports survival.
//   pnpm balance --seeds 24 --workers 4 [--from 1] [--cap 400] [--check]
// Each seed runs in a worker thread. --check exits non-zero when the median is outside 60–140 or
// p05 < 15 (GDD §9.1 difficulty targets). Survival = the turn the run was lost on (or --cap).
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createRun } from '../src/core/index.ts';
import { botMove, playMove, type BotOptions } from './bot.ts';

export const BOT_BALANCE: BotOptions = {
  aims: Array.from({ length: 20 }, (_, i) => 8 + i * 16),
  cells: 3,
};

/** Turn on which bot v1 loses seed `seed` (or `cap` if it is still alive). */
export function survival(seed: number, cap: number): number {
  const run = createRun({ mode: { kind: 'endless' }, seed, ability: 'powerShot' });
  while (run.state.phase === 'AIMING' && run.state.turn < cap)
    playMove(run, botMove(run, BOT_BALANCE));
  return run.state.turn;
}

export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return Number.NaN;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[i] as number;
}

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? Number(process.argv[i + 1]) : fallback;
  if (!Number.isInteger(v) || v < 1) throw new Error(`--${name} must be a positive integer`);
  return v;
}

if (!isMainThread) {
  const { seed, cap } = workerData as { seed: number; cap: number };
  parentPort?.postMessage(survival(seed, cap));
} else if (process.argv[1]?.endsWith('balance.ts')) {
  const seeds = arg('seeds', 24);
  const from = arg('from', 1);
  const cap = arg('cap', 400);
  const workers = Math.min(arg('workers', availableParallelism()), seeds);
  const check = process.argv.includes('--check');
  const results: number[] = [];
  let next = 0;
  const t0 = Date.now();
  const runOne = (): Promise<void> => {
    if (next >= seeds) return Promise.resolve();
    const seed = from + next++;
    return new Promise<number>((resolve, reject) => {
      const w = new Worker(new URL(import.meta.url), {
        workerData: { seed, cap },
        execArgv: ['--import', 'tsx'],
      });
      w.once('message', (t: number) => {
        resolve(t);
      });
      w.once('error', reject);
    }).then((t) => {
      results.push(t);
      console.log(`seed ${seed}: turn ${t}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
      return runOne();
    });
  };
  await Promise.all(Array.from({ length: workers }, runOne));
  const sorted = [...results].sort((a, b) => a - b);
  const median = percentile(sorted, 0.5);
  const p05 = percentile(sorted, 0.05);
  const capped = results.filter((t) => t >= cap).length;
  console.log(JSON.stringify({ seeds, cap, median, p05, capped, sorted }));
  if (check && (median < 60 || median > 140 || p05 < 15)) {
    console.error(`BAL-01 out of band: median ${median} (60–140), p05 ${p05} (≥ 15)`);
    process.exitCode = 1;
  }
}
