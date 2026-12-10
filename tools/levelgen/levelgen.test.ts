// Level pipeline (Tech Spec §9; Test Plan BAL-02..04).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel, type LevelDef } from '../../src/core/index';
import { LEVELS } from '../../src/content/levels/index';
import { TUTORIAL } from '../../src/content/levels/tutorial';
import {
  CHAPTERS,
  LAST_LEVEL,
  generateCandidate,
  genBalls,
  genBaseHp,
  genRows,
  levelSeed,
  target,
  themeOf,
} from './generate';
import {
  FROZEN_LAST,
  FROZEN_REBUILT,
  LEVELS_FILE,
  SOLUTIONS_FILE,
  buildLevel,
  levelsText,
  mergeLevels,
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
    for (const i of [25, 40, 60, 99, 100, 150, 200, 201, 300, 500])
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

  it('BAL-05 chapters: 12 of 25 from L201, slower size curves, themed mixes', () => {
    expect(CHAPTERS.map((c) => c.name)).toEqual([
      'Steel Maze',
      'Bomb Field',
      'Prism',
      'Laser Grid',
      'Lockdown',
      'Swarm',
      'Iron Vault',
      'Powder Keg',
      'Glass Angles',
      'Crossfire',
      'Deep Lock',
      'Hive',
    ]);
    expect([themeOf(200), themeOf(501)]).toEqual([null, null]);
    expect(themeOf(201)?.name).toBe('Steel Maze');
    expect(themeOf(500)?.name).toBe('Hive');
    expect([201, 299, 300, 400, 500].map(genRows)).toEqual([14, 14, 15, 16, 16]);
    expect([201, 225, 500].map(genBalls)).toEqual([28, 29, 40]);
    expect([201, 205, 500].map(genBaseHp)).toEqual([123, 124, 183]);
    expect(CHAPTERS.map((c) => c.piece)).toEqual([
      'PM',
      'PB',
      'PM',
      'PD',
      'PA',
      'PS',
      'PM',
      'PB',
      'PM',
      'PD',
      'PA',
      'PS',
    ]);
    const count = (codes: string[], re: RegExp): number => codes.filter((c) => re.test(c)).length;
    // Twists show up in the mix: compare 40 candidates of a chapter with the base mix at L200.
    const mix = (i: number, re: RegExp): number => {
      let n = 0;
      for (let a = 0; a < 40; a++) n += count(generateCandidate(i, a).rows.flat(), re);
      return n;
    };
    expect(mix(230, /^B/)).toBeGreaterThan(2 * mix(200, /^B/)); // Bomb Field
    expect(mix(255, /^T/)).toBeGreaterThan(2 * mix(200, /^T/)); // Prism
    expect(mix(280, /^L/)).toBeGreaterThan(2 * mix(200, /^L/)); // Laser Grid
    expect(mix(330, /^C/)).toBeGreaterThan(2 * mix(200, /^C/)); // Swarm
    expect(mix(205, /^X$/)).toBeGreaterThan(1.4 * mix(200, /^X$/)); // Steel Maze
    for (const i of [301, 320, 451, 470])
      for (let a = 0; a < 10; a++) {
        // Lockdown: one lane, so exactly 7 walls when the Core has all 8 neighbours.
        const rows = generateCandidate(i, a).rows;
        const r = rows.findIndex((row) => row.includes('K'));
        const c = (rows[r] as string[]).indexOf('K');
        if (r < 1 || c < 1 || c > 7) continue;
        let walls = 0;
        for (let dr = -1; dr <= 1; dr++)
          for (let dc = -1; dc <= 1; dc++)
            if (dr !== 0 || dc !== 0) {
              const code = (rows[r + dr] as string[])[c + dc] ?? '.';
              if (code === 'X' || code.startsWith('S')) walls++;
            }
        expect(walls, `level ${i} attempt ${a}`).toBe(7);
      }
  });

  it('BAL-05 levelgen keeps committed levels outside --from..--to', () => {
    const mk = (id: number, par3: number): LevelDef => ({ ...(LEVELS[30] as LevelDef), id, par3 });
    const merged = mergeLevels([mk(25, 1), mk(26, 1), mk(27, 1)], [mk(26, 9)], 26, 26);
    expect(merged.map((l) => [l.id, l.par3])).toEqual([
      [25, 1],
      [26, 9],
      [27, 1],
    ]);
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

  it('BAL-02 ships 500 levels', () => {
    expect(LEVELS.length).toBe(500);
    expect(LAST_LEVEL).toBe(500);
  });

  it('BAL-05 levels 1–200 are frozen: the chapters left their layouts byte-identical', () => {
    // sha256 of levelsText(levels 25–200) as shipped on 2026-12-09 (players have progress there),
    // pars left out: a rule change may raise a frozen level's pars, never its layout (resolveFrozen).
    // FROZEN_REBUILT levels (167, portal rule 2026-12-10) were rebuilt and are left out too.
    const frozen = LEVELS.filter(
      (l) => l.id > TUTORIAL.length && l.id <= FROZEN_LAST && !FROZEN_REBUILT.includes(l.id),
    );
    const text = levelsText(frozen.map((l) => ({ ...l, par3: 0, par2: 0 })));
    expect(createHash('sha256').update(text).digest('hex')).toBe(
      '55014214412e994b2536d8fab13be28e766aeee0f574913377c6c82e7326ef95',
    );
  });

  it('BAL-05 every chapter level holds its chapter piece and follows its twist', () => {
    for (const level of LEVELS.filter((l) => l.id > 200)) {
      const theme = themeOf(level.id);
      expect(theme, `level ${level.id}`).not.toBeNull();
      if (theme?.piece != null) expect(level.pieces, `level ${level.id}`).toContain(theme.piece);
      expect(level.rows, `level ${level.id}`).toHaveLength(genRows(level.id));
      expect(level.balls, `level ${level.id}`).toBe(genBalls(level.id));
    }
  });

  // Replays run in blocks of 25 so each test stays well inside the timeout on CI runners. Under
  // coverage on CI, replaying all of 201–500 took 20+ minutes, so every commit replays 1–200 and
  // every 10th chapter level; nightly sets BAL_FULL=1 to replay all 500 (CI/CD §2).
  const full = process.env.BAL_FULL === '1';
  it.each(Array.from({ length: 20 }, (_, k) => 1 + 25 * k))(
    'BAL-02 levels %i+ are won by their bot solutions within par2',
    SLOW,
    (from) => {
      const block = LEVELS.slice(from - 1, from + 24);
      for (const level of block.filter((l) => full || l.id <= 200 || l.id % 10 === 0)) {
        const run = replaySolution(level, movesFor(level.id));
        expect(run.state.phase, `level ${level.id}`).toBe('WON');
        expect(run.state.turn, `level ${level.id}`).toBeLessThanOrEqual(level.par2);
        // Generated levels: par3 is the bot's turns. Frozen ones keep their pars when the bot
        // re-solves them faster (resolveFrozen never lowers a par).
        const frozen = level.id <= FROZEN_LAST && !FROZEN_REBUILT.includes(level.id);
        if (level.id > TUTORIAL.length && !frozen)
          expect(run.state.turn, `level ${level.id}`).toBe(level.par3);
        if (frozen) expect(run.state.turn, `level ${level.id}`).toBeLessThanOrEqual(level.par3);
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
