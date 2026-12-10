// Level pipeline (Tech Spec §9):
//   pnpm levelgen [--from 25] [--to 500] [--workers N] [--check]
// Builds levels from..to (generate → bot-validate → par), solves the hand-made tutorial levels
// (1–24, BAL-04), and merges them into src/content/levels/levels.json and the bot's solutions
// (tools/levelgen/solutions.json, replayed by BAL-02/04 and GLD-03); committed levels outside
// from..to are kept as they are. Output is byte-identical across runs and machines (BAL-03);
// --check regenerates and compares with the committed files instead of writing them (nightly,
// sharded by range).
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { parseLevel, type LevelDef } from '../../src/core/index.ts';
import { TUTORIAL } from '../../src/content/levels/tutorial.ts';
import { LAST_LEVEL, generateCandidate, target } from './generate.ts';
import { solveLevel, type BotMove } from './solve.ts';

export const MAX_ATTEMPTS = 200;
export const LEVELS_FILE = new URL('../../src/content/levels/levels.json', import.meta.url);
export const SOLUTIONS_FILE = new URL('./solutions.json', import.meta.url);

export interface Built {
  level: LevelDef;
  moves: BotMove[];
  attempt: number;
}

/** par3 = bot turns, par2 = bot turns + ceil(0.3 × bot turns) (Tech Spec §9 step 4). */
export function pars(turns: number): { par3: number; par2: number } {
  return { par3: turns, par2: turns + Math.ceil(0.3 * turns) };
}

/** Steps 1–4 for level i: the first attempt the bot wins within target(i) ± 2 turns. */
export function buildLevel(i: number): Built {
  const t = target(i);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const cand = parseLevel(generateCandidate(i, attempt));
    const sol = solveLevel(cand, { maxTurns: t + 2 });
    if (!sol.won || sol.turns < t - 2 || sol.turns > t + 2) continue;
    return { level: { ...cand, ...pars(sol.turns) }, moves: sol.moves, attempt };
  }
  throw new Error(`level ${i}: no candidate in ${MAX_ATTEMPTS} attempts`);
}

/** Tutorial level as a LevelDef (seed = id). */
export function tutorialLevel(id: number): LevelDef {
  const t = TUTORIAL.find((x) => x.id === id);
  if (t === undefined) throw new Error(`no tutorial level ${id}`);
  return parseLevel({
    id: t.id,
    seed: t.id,
    balls: t.balls,
    startRow: t.startRow,
    rows: t.rows.map((r) => r.trim().split(/\s+/)),
    pieces: t.pieces,
    par3: t.par3,
    par2: t.par2,
    abilityHint: t.abilityHint,
  });
}

/** BAL-04: the bot solves a tutorial level within par2 using only its listed pieces. */
export function solveTutorial(id: number): Built {
  const level = tutorialLevel(id);
  const sol = solveLevel(level, { maxTurns: level.par2 });
  if (!sol.won) throw new Error(`tutorial level ${id}: bot did not win within par2 ${level.par2}`);
  return { level, moves: sol.moves, attempt: 0 };
}

// ---- stable output -------------------------------------------------------------------------

function levelJson(l: LevelDef): string {
  const rows = l.rows.map((r) => `      ${JSON.stringify(r)}`).join(',\n');
  const head = { id: l.id, seed: l.seed, balls: l.balls, startRow: l.startRow };
  const fields = Object.entries(head)
    .map(([k, v]) => `    "${k}": ${JSON.stringify(v)},`)
    .join('\n');
  const hint = l.abilityHint === undefined ? '' : `,\n    "abilityHint": "${l.abilityHint}"`;
  return `  {\n${fields}\n    "rows": [\n${rows}\n    ],\n    "pieces": ${JSON.stringify(l.pieces)},\n    "par3": ${l.par3},\n    "par2": ${l.par2}${hint}\n  }`;
}

export function levelsText(levels: readonly LevelDef[]): string {
  return `{\n"levels": [\n${levels.map(levelJson).join(',\n')}\n]\n}\n`;
}

/** Committed generated levels with ids outside from..to, replaced by `built` inside it. */
export function mergeLevels(
  committed: readonly LevelDef[],
  built: readonly LevelDef[],
  from: number,
  to: number,
): LevelDef[] {
  const keep = committed.filter((l) => l.id < from || l.id > to);
  return [...keep, ...built].sort((a, b) => a.id - b.id);
}

export function solutionsText(sol: ReadonlyMap<number, readonly BotMove[]>): string {
  const ids = [...sol.keys()].sort((a, b) => a - b);
  const body = ids
    .map((id) => {
      const moves = (sol.get(id) ?? []).map((m) => `    ${JSON.stringify(m)}`).join(',\n');
      return `  "${id}": [\n${moves}\n  ]`;
    })
    .join(',\n');
  return `{\n${body}\n}\n`;
}

// ---- CLI -----------------------------------------------------------------------------------

type Job = { kind: 'gen' | 'tut'; id: number };

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? Number(process.argv[i + 1]) : fallback;
  if (!Number.isInteger(v) || v < 1) throw new Error(`--${name} must be a positive integer`);
  return v;
}

if (!isMainThread) {
  const job = workerData as Job;
  parentPort?.postMessage(job.kind === 'gen' ? buildLevel(job.id) : solveTutorial(job.id));
} else if (process.argv[1]?.endsWith('levelgen.ts')) {
  const from = arg('from', 25);
  const to = arg('to', LAST_LEVEL);
  const check = process.argv.includes('--check');
  const jobs: Job[] = [
    ...TUTORIAL.map((t) => ({ kind: 'tut' as const, id: t.id })),
    ...Array.from({ length: to - from + 1 }, (_, k) => ({ kind: 'gen' as const, id: from + k })),
  ];
  const workers = Math.min(arg('workers', availableParallelism()), jobs.length);
  const done = new Map<number, Built>();
  const t0 = Date.now();
  let next = 0;
  const runOne = (): Promise<void> => {
    const job = jobs[next++];
    if (job === undefined) return Promise.resolve();
    return new Promise<Built>((resolve, reject) => {
      const w = new Worker(new URL(import.meta.url), {
        workerData: job,
        execArgv: ['--import', 'tsx'],
      });
      w.once('message', resolve);
      w.once('error', reject);
    }).then((b) => {
      done.set(job.id, b);
      const s = ((Date.now() - t0) / 1000).toFixed(0);
      console.log(
        `level ${job.id}: ${job.kind === 'gen' ? `attempt ${b.attempt}, ` : ''}par ${b.level.par3}/${b.level.par2}, bot ${b.moves.length} turns  (${s} s)`,
      );
      return runOne();
    });
  };
  await Promise.all(Array.from({ length: workers }, runOne));

  const generated = jobs
    .filter((j) => j.kind === 'gen')
    .map((j) => (done.get(j.id) as Built).level);
  const committed = JSON.parse(readFileSync(LEVELS_FILE, 'utf8')) as { levels: LevelDef[] };
  const oldSol = JSON.parse(readFileSync(SOLUTIONS_FILE, 'utf8')) as Record<string, BotMove[]>;
  const sol = new Map<number, BotMove[]>();
  for (const [id, moves] of Object.entries(oldSol))
    if (Number(id) > TUTORIAL.length && (Number(id) < from || Number(id) > to))
      sol.set(Number(id), moves);
  for (const [id, b] of done) sol.set(id, b.moves);
  const outs: [URL, string][] = [
    [LEVELS_FILE, levelsText(mergeLevels(committed.levels, generated, from, to))],
    [SOLUTIONS_FILE, solutionsText(sol)],
  ];
  for (const [url, text] of outs) {
    if (check) {
      const same = readFileSync(url, 'utf8') === text;
      console.log(`${same ? 'identical' : 'DIFFERS'}: ${url.pathname}`);
      if (!same) process.exitCode = 1;
    } else {
      writeFileSync(url, text);
      console.log(`wrote ${url.pathname}`);
    }
  }
}
