// Regenerates golden files (Test Plan §4.16). Only run with a documented reason:
//   pnpm golden:update   then commit as  test(golden): regenerate — <reason>
import { writeFileSync } from 'node:fs';
import { AIM_TABLE, createRun, restoreRun, type Run } from '../src/core/index.ts';
import { spawnRowCodes } from '../src/core/board/spawn.ts';
import { fireAndResolve, replay, type GoldenReplay } from '../tests/support/index.ts';

const dir = new URL('../tests/golden/', import.meta.url);
const write = (name: string, data: unknown): void => {
  writeFileSync(new URL(name, dir), `${JSON.stringify(data, null, 2)}\n`);
  console.log(`wrote tests/golden/${name}`);
};

// GEN-01: rows for seeds 1–5 at turns 1, 10, 50, 120, each from a fresh seedRng(seed).
const seeds = [1, 2, 3, 4, 5];
const turns = [1, 10, 50, 120];
const rows: Record<string, string[]> = {};
for (const seed of seeds)
  for (const turn of turns) rows[`${seed}:${turn}`] = spawnRowCodes(turn, seed);
write('spawn.json', { seeds, turns, rows });

/**
 * Script aims with a greedy one-turn lookahead so the replay survives long enough to cover many
 * turns: try every 8th AIM_TABLE entry on a restored copy, keep the one that doesn't lose and
 * destroys the most (ties → lower index). The recorded aims are the script; replays don't search.
 */
function scriptAims(seed: number, turns: number): number[] {
  const run: Run = createRun({ mode: { kind: 'endless' }, seed, ability: 'powerShot' });
  const aims: number[] = [];
  for (let t = 0; t < turns && run.state.phase === 'AIMING'; t++) {
    const snap = run.snapshot();
    let best = 164;
    let bestScore = -Infinity;
    for (let i = 0; i < AIM_TABLE.length; i += 8) {
      const trial = restoreRun(snap);
      fireAndResolve(trial, AIM_TABLE[i] ?? { x: 0, y: -1 });
      const score =
        (trial.state.phase === 'LOST' ? -1e9 : 0) +
        trial.state.stats.damageDealt +
        50 * trial.state.ballCount;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    aims.push(best);
    fireAndResolve(run, AIM_TABLE[best] ?? { x: 0, y: -1 });
  }
  while (aims.length < turns) aims.push(164);
  return aims;
}

// GLD-01: endless seed 1, 50 scripted aims (AIM_TABLE indices), no pieces.
const aims = scriptAims(1, 50);
const r = replay({ seed: 1, aims });
const gld01: GoldenReplay = { id: 'GLD-01', seed: 1, aims, hashes: r.hashes, final: r.final };
write('gld-01.json', gld01);
