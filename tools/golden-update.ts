// Regenerates golden files (Test Plan §4.16). Only run with a documented reason:
//   pnpm golden:update   then commit as  test(golden): regenerate — <reason>
import { readFileSync, writeFileSync } from 'node:fs';
import { AIM_TABLE, createRun, restoreRun, stateHash, type Run } from '../src/core/index.ts';
import { levelById } from '../src/content/levels/index.ts';
import { playLevelMove, replaySolution } from './levelgen/solve.ts';
import { spawnRowCodes } from '../src/core/board/spawn.ts';
import {
  fireAndResolve,
  replay,
  replayMoves,
  type GoldenMove,
  type GoldenMovesReplay,
  type GoldenReplay,
} from '../tests/support/index.ts';
import { botMove, playMove, type BotOptions } from './bot.ts';
import type { AbilityId } from '../src/core/index.ts';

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

/** Bot-scripted moves for `turns` turns (padded with straight-up shots if the run ends early). */
function botScript(seed: number, ability: AbilityId, turns: number, o: BotOptions): GoldenMove[] {
  const run = createRun({ mode: { kind: 'endless' }, seed, ability });
  const moves: GoldenMove[] = [];
  for (let t = 0; t < turns && run.state.phase === 'AIMING'; t++) {
    const m = botMove(run, o);
    moves.push(m);
    playMove(run, m);
  }
  while (moves.length < turns) moves.push({ aim: 164, placement: null, ability: false });
  return moves;
}

function movesReplay(id: string, seed: number, ability: AbilityId, moves: GoldenMove[]) {
  const r = replayMoves({ seed, ability, moves });
  const g: GoldenMovesReplay = { id, seed, ability, moves, hashes: r.hashes, final: r.final };
  return g;
}

const fast: BotOptions = { aims: Array.from({ length: 20 }, (_, i) => 8 + i * 16), cells: 3 };

// GLD-02: endless seed 7, specials-heavy, bot-played, 80 turns.
write('gld-02.json', movesReplay('GLD-02', 7, 'powerShot', botScript(7, 'powerShot', 80, fast)));

// GLD-04: each ability used at least twice (the bot fires it whenever the meter is full).
const abilities: AbilityId[] = ['powerShot', 'shockwave', 'pierce'];
write('gld-04.json', {
  id: 'GLD-04',
  runs: abilities.map((a) => movesReplay('GLD-04', 5, a, botScript(5, a, 40, fast))),
});

// GLD-05: endless seed 3, a placement every turn (all piece types), 60 turns.
write(
  'gld-05.json',
  movesReplay(
    'GLD-05',
    3,
    'powerShot',
    botScript(3, 'powerShot', 60, { ...fast, forcePlacement: true }),
  ),
);

// GLD-03: levels 1, 5, 10, 16, 24 played with the level bot's recorded solutions
// (tools/levelgen/solutions.json, written by `pnpm levelgen`), with per-turn hashes.
const solutions = JSON.parse(
  readFileSync(new URL('./levelgen/solutions.json', import.meta.url), 'utf8'),
) as Record<string, GoldenMove[]>;
write('gld-03.json', {
  id: 'GLD-03',
  runs: [1, 5, 10, 16, 24].map((id) => {
    const level = levelById(id);
    if (level === undefined) throw new Error(`no level ${id}`);
    const moves = solutions[String(id)] ?? [];
    const run = replaySolution(level, []);
    const hashes: string[] = [];
    for (const m of moves) {
      playLevelMove(run, m);
      hashes.push(stateHash(run));
    }
    return { level: id, moves, hashes, final: { phase: run.state.phase, turn: run.state.turn } };
  }),
});
