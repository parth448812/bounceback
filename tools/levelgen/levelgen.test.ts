// Level pipeline (Tech Spec §9; Test Plan BAL-02..04).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel, type LevelDef } from '../../src/core/index';
import { LEVELS } from '../../src/content/levels/index';
import { TUTORIAL } from '../../src/content/levels/tutorial';
import { generateCandidate, genBalls, genBaseHp, genRows, levelSeed, target } from './generate';
import {
  LEVELS_FILE,
  SOLUTIONS_FILE,
  buildLevel,
  levelsText,
  pars,
  solveTutorial,
} from './levelgen';
import { replaySolution, type BotMove } from './solve';

const SLOW = { timeout: 180_000 };
const solutions = JSON.parse(readFileSync(SOLUTIONS_FILE, 'utf8')) as Record<string, BotMove[]>;
const movesFor = (id: number): BotMove[] => {
  const m = solutions[String(id)];
  if (m === undefined) throw new Error(`no solution for level ${id}`);
  return m;
};

describe('levelgen candidates (Tech Spec §9 step 1)', () => {
  it('BAL-03 candidates are seeded by (i, attempt) and follow the generation rules', () => {
    expect(levelSeed(25, 0)).toBe(levelSeed(25, 0));
    expect(levelSeed(25, 0)).not.toBe(levelSeed(25, 1));
    expect(levelSeed(25, 0)).not.toBe(levelSeed(26, 0));
    for (const i of [25, 40, 60, 99, 100, 150, 200])
      for (let a = 0; a < 5; a++) {
        const c = generateCandidate(i, a);
        expect(generateCandidate(i, a)).toEqual(c);
        const l = parseLevel(c); // passes the guard: one K, rows of 9, paired portals
        expect(l.rows).toHaveLength(genRows(i));
        const coreRow = l.rows.findIndex((r) => r.includes('K'));
        expect(coreRow).toBeLessThan(Math.max(1, Math.floor(l.rows.length / 3)));
        expect(l.balls).toBe(genBalls(i));
        expect(l.pieces.length).toBeGreaterThanOrEqual(2);
        expect(l.pieces.length).toBeLessThanOrEqual(6);
        const hp = l.rows.flat().flatMap((code) => {
          const m = /^S(\d+)$/.exec(code);
          return m ? [Number(m[1])] : [];
        });
        for (const h of hp) expect([genBaseHp(i), Math.ceil(1.5 * genBaseHp(i))]).toContain(h);
      }
    expect([genRows(25), genRows(100), genBalls(25), genBalls(100)]).toEqual([7, 10, 6, 15]);
    expect([genBaseHp(25), genBaseHp(100)]).toEqual([18, 63]);
    expect([genRows(200), genBalls(200), genBaseHp(200)]).toEqual([14, 28, 123]);
  });

  it('BAL-02 target(i) and pars follow Tech Spec §9 steps 3–4', () => {
    expect([25, 44, 45, 100, 145, 500].map(target)).toEqual([4, 4, 5, 7, 10, 10]);
    expect(pars(4)).toEqual({ par3: 4, par2: 6 });
    expect(pars(7)).toEqual({ par3: 7, par2: 10 });
  });
});

describe('shipped levels (BAL-02..04)', () => {
  it(
    'BAL-03 building a level twice is byte-identical and matches the committed files',
    SLOW,
    () => {
      const a = buildLevel(25);
      const b = buildLevel(25);
      expect(levelsText([a.level])).toBe(levelsText([b.level]));
      expect(a.moves).toEqual(b.moves);
      const committed = (
        JSON.parse(readFileSync(LEVELS_FILE, 'utf8')) as { levels: LevelDef[] }
      ).levels.find((l) => l.id === 25);
      expect(a.level).toEqual(committed);
      expect(a.moves).toEqual(movesFor(25));
    },
  );

  it('BAL-02 ships 200 levels', () => {
    expect(LEVELS.length).toBe(200);
  });

  // Replays run in blocks of 25 so each test stays well inside the timeout on CI runners.
  it.each([1, 26, 51, 76, 101, 126, 151, 176])(
    'BAL-02 levels %i+ are won by their bot solutions within par2',
    SLOW,
    (from) => {
      for (const level of LEVELS.slice(from - 1, from + 24)) {
        const run = replaySolution(level, movesFor(level.id));
        expect(run.state.phase, `level ${level.id}`).toBe('WON');
        expect(run.state.turn, `level ${level.id}`).toBeLessThanOrEqual(level.par2);
        if (level.id > TUTORIAL.length)
          expect(run.state.turn, `level ${level.id}`).toBe(level.par3);
      }
    },
  );

  it('BAL-02 the rolling 10-level mean of par3 never drops by more than 1', () => {
    const par3 = LEVELS.map((l) => l.par3);
    const means: number[] = [];
    for (let k = 0; k + 10 <= par3.length; k++)
      means.push(par3.slice(k, k + 10).reduce((s, x) => s + x, 0) / 10);
    for (let k = 1; k < means.length; k++)
      expect(means[k] as number, `window ${k + 1}`).toBeGreaterThanOrEqual(
        (means[k - 1] as number) - 1,
      );
  });

  it(
    'BAL-04 the bot solves every tutorial level within par2 using only its listed pieces',
    SLOW,
    () => {
      for (const t of TUTORIAL) {
        const b = solveTutorial(t.id);
        const run = replaySolution(b.level, b.moves);
        expect(run.state.phase, `level ${t.id}`).toBe('WON');
        expect(run.state.turn, `level ${t.id}`).toBeLessThanOrEqual(t.par2);
        // Placements can only come from the level's queue (PCE-12), so count them against it.
        const used = b.moves.flatMap((m) => (m.placement ? [m.placement.type] : []));
        expect(used.length, `level ${t.id}`).toBeLessThanOrEqual(t.pieces.length);
        expect(b.moves).toEqual(movesFor(t.id));
      }
    },
  );
});
