import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AIM_TABLE, createRun, stateHash } from '../../src/core/index';
import { levelById } from '../../src/content/levels/index';
import {
  resolve,
  replay,
  replayMoves,
  type GoldenMove,
  type GoldenMovesReplay,
  type GoldenReplay,
} from '../support/index';

function load(name: string): GoldenReplay {
  return JSON.parse(readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')) as GoldenReplay;
}

// Replays with many balls take seconds each; shared CI runners are several times slower.
const SLOW = { timeout: 180_000 };

describe('golden replays (Test Plan §4.16)', () => {
  it('GLD-01 endless seed 1, 50 scripted aims, no pieces → recorded per-turn hashes', () => {
    const g = load('gld-01.json');
    expect(g.id).toBe('GLD-01');
    expect(g.seed).toBe(1);
    expect(g.aims).toHaveLength(50);
    const got = replay(g);
    expect(got.hashes).toEqual(g.hashes);
    expect(got.final).toEqual(g.final);
  });

  const loadMoves = (name: string): GoldenMovesReplay[] => {
    const raw = JSON.parse(readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')) as
      GoldenMovesReplay | { runs: GoldenMovesReplay[] };
    return 'runs' in raw ? raw.runs : [raw];
  };
  const check = (g: GoldenMovesReplay): void => {
    const got = replayMoves(g);
    expect(got.hashes).toEqual(g.hashes);
    expect(got.final).toEqual(g.final);
  };

  it(
    'GLD-02 endless seed 7, specials-heavy (bot, 80 turns) → recorded per-turn hashes',
    SLOW,
    () => {
      const [g] = loadMoves('gld-02.json');
      if (!g) throw new Error('empty');
      expect([g.id, g.seed]).toEqual(['GLD-02', 7]);
      expect(g.moves).toHaveLength(80);
      check(g);
    },
  );

  it('GLD-04 each ability used at least twice → recorded per-turn hashes', SLOW, () => {
    const runs = loadMoves('gld-04.json');
    expect(runs.map((r) => r.ability)).toEqual(['powerShot', 'shockwave', 'pierce']);
    for (const g of runs) {
      expect(g.moves.filter((m) => m.ability).length, g.ability).toBeGreaterThanOrEqual(2);
      check(g);
    }
  });

  it('GLD-05 endless seed 3 with a placement every turn (all piece types), 60 turns', SLOW, () => {
    const [g] = loadMoves('gld-05.json');
    if (!g) throw new Error('empty');
    expect([g.id, g.seed]).toEqual(['GLD-05', 3]);
    expect(g.moves).toHaveLength(60);
    expect(g.moves.every((m) => m.placement !== null)).toBe(true);
    const types = new Set(g.moves.map((m) => m.placement?.type));
    expect([...types].sort()).toEqual(['booster', 'bumper', 'mirror', 'portal', 'splitter']);
    check(g);
  });

  it('GLD-03 levels 1, 5, 10, 16, 24 (bot solutions) → won at the recorded turns', () => {
    const g = JSON.parse(readFileSync(new URL('./gld-03.json', import.meta.url), 'utf8')) as {
      runs: {
        level: number;
        moves: GoldenMove[];
        hashes: string[];
        final: { phase: string; turn: number };
      }[];
    };
    expect(g.runs.map((r) => r.level)).toEqual([1, 5, 10, 16, 24]);
    for (const r of g.runs) {
      const level = levelById(r.level);
      if (level === undefined) throw new Error(`no level ${r.level}`);
      const run = createRun({
        mode: { kind: 'level', level },
        seed: level.seed,
        ability: 'powerShot',
      });
      const hashes: string[] = [];
      for (const m of r.moves) {
        if (m.placement) expect(run.setPlacement(m.placement).ok).toBe(true);
        const dir = AIM_TABLE[m.aim];
        if (dir === undefined) throw new Error(`bad aim ${m.aim}`);
        expect(run.fire(dir).ok).toBe(true);
        resolve(run);
        hashes.push(stateHash(run));
      }
      expect(hashes, `level ${r.level}`).toEqual(r.hashes);
      expect({ phase: run.state.phase, turn: run.state.turn }).toEqual(r.final);
      expect(r.final.phase).toBe('WON');
    }
  });
});
