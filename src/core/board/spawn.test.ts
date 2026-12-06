import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatCell } from './codes';
import { seedRng } from '../rng';
import { spawnRowCodes, spawnRow } from './spawn';
import type { Cell } from '../types';
import { EMPTY } from './grid';

const golden = JSON.parse(
  readFileSync(new URL('../../../tests/golden/spawn.json', import.meta.url), 'utf8'),
) as { seeds: number[]; turns: number[]; rows: Record<string, string[]> };

function spawnAt(turn: number, seed: number): Cell[] {
  const row: Cell[] = Array.from({ length: 9 }, () => EMPTY);
  spawnRow(turn, seedRng(seed), row, 0, 1);
  return row;
}

describe('row generator (GDD RULE-GEN-01..09)', () => {
  it('GEN-01 rows for seeds 1–5 at turns 1, 10, 50, 120 match tests/golden/spawn.json', () => {
    expect(golden.seeds).toEqual([1, 2, 3, 4, 5]);
    expect(golden.turns).toEqual([1, 10, 50, 120]);
    for (const seed of golden.seeds) {
      for (const turn of golden.turns) {
        expect(spawnRowCodes(turn, seed), `seed ${seed} turn ${turn}`).toEqual(
          golden.rows[`${seed}:${turn}`],
        );
      }
    }
  });

  it('GEN-02 block count within the clamp formula, exactly one ring, ≤ 9 entities, ids sequential', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.integer({ min: 1, max: 400 }),
        (seed, turn) => {
          const row: Cell[] = Array.from({ length: 9 }, () => EMPTY);
          const next = spawnRow(turn, seedRng(seed), row, 0, 100);
          const blocks = row.filter((c) => c.kind === 'block').length;
          const rings = row.filter((c) => c.kind === 'pickup' && c.type === 'ring').length;
          const bonus = Math.floor(turn / 20);
          expect(blocks).toBeGreaterThanOrEqual(Math.min(Math.max(2 + bonus, 2), 6));
          expect(blocks).toBeLessThanOrEqual(Math.min(Math.max(4 + bonus, 2), 6));
          expect(rings).toBe(1);
          const ents = row.filter((c) => c.kind !== 'empty');
          expect(ents.length).toBeLessThanOrEqual(9);
          expect(next).toBe(100 + ents.length);
          expect(ents.map((c) => c.id).sort((a, b) => a - b)).toEqual(ents.map((_, i) => 100 + i));
        },
      ),
      { numRuns: 200 },
    );
  });

  it('GEN-03 HP is turn or 2·turn (Bomb: ceil(1.5·HP), Steel: ∞) and maxHp = hp', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.integer({ min: 1, max: 400 }),
        (seed, turn) => {
          for (const c of spawnAt(turn, seed)) {
            if (c.kind !== 'block') continue;
            expect(c.maxHp).toBe(c.hp);
            if (c.type === 'steel') expect(c.hp).toBe(Infinity);
            else if (c.type === 'bomb')
              expect([Math.ceil(1.5 * turn), Math.ceil(3 * turn)]).toContain(c.hp);
            else expect([turn, 2 * turn]).toContain(c.hp);
            expect(c.shape === 'square').toBe(c.type !== 'triangle');
            expect(c.moveDir !== undefined).toBe(c.type === 'moving');
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('GEN-02 blocks can land in any of the 9 columns', () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 200; seed++)
      spawnAt(3, seed).forEach((c, col) => {
        if (c.kind === 'block') seen.add(col);
      });
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('GEN-04 (property) no Triangle < 5, Laser < 10, Bomb < 15, Cluster < 20, Steel < 25, Moving < 35', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.integer({ min: 1, max: 60 }),
        (seed, turn) => {
          for (const c of spawnAt(turn, seed)) {
            if (c.kind === 'block') {
              const min = { square: 1, triangle: 5, bomb: 15, cluster: 20, steel: 25, moving: 35 };
              expect(turn).toBeGreaterThanOrEqual(min[c.type]);
            }
            if (c.kind === 'pickup' && c.type.startsWith('laser'))
              expect(turn).toBeGreaterThanOrEqual(10);
          }
        },
      ),
      { numRuns: 500 },
    );
    // …and every special does show up once it is unlocked.
    const types = new Set<string>();
    for (let seed = 0; seed < 400; seed++)
      for (const c of spawnAt(60, seed)) {
        if (c.kind === 'block') types.add(c.type);
        if (c.kind === 'pickup') types.add(c.type);
        if (c.kind === 'block' && c.type === 'triangle') types.add(c.shape);
        if (c.kind === 'block' && c.type === 'moving') types.add(`move${c.moveDir}`);
      }
    for (const t of [
      'square',
      'triangle',
      'bomb',
      'cluster',
      'steel',
      'moving',
      'coin',
      'laserH',
      'laserV',
      'laserX',
      'triNE',
      'triNW',
      'triSE',
      'triSW',
      'move1',
      'move-1',
    ])
      expect(types.has(t), t).toBe(true);
  });

  it('GEN-05 (property) at most one Steel per row', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.integer({ min: 25, max: 400 }),
        (seed, turn) => {
          const steel = spawnAt(turn, seed).filter((c) => c.kind === 'block' && c.type === 'steel');
          expect(steel.length).toBeLessThanOrEqual(1);
        },
      ),
      { numRuns: 500 },
    );
  });

  it('GEN-06 statistical, 20 000 rows at turn 101: heavy 0.35, coin 0.25, laser 0.15 (± 0.02)', () => {
    let heavy = 0;
    let blocks = 0;
    let coins = 0;
    let lasers = 0;
    const N = 20_000;
    for (let seed = 0; seed < N; seed++) {
      for (const c of spawnAt(101, seed)) {
        if (c.kind === 'block' && c.type !== 'steel') {
          blocks++;
          if (c.hp === 202 || c.hp === 303) heavy++;
        }
        if (c.kind === 'pickup' && c.type === 'coin') coins++;
        if (c.kind === 'pickup' && c.type.startsWith('laser')) lasers++;
      }
    }
    expect(Math.abs(heavy / blocks - 0.35)).toBeLessThan(0.02);
    expect(Math.abs(coins / N - 0.25)).toBeLessThan(0.02);
    expect(Math.abs(lasers / N - 0.15)).toBeLessThan(0.02);
  });

  it('GEN-07 a Golden Core is present iff turn % 10 = 0', () => {
    for (let seed = 0; seed < 50; seed++) {
      for (const turn of [9, 10, 11, 20, 55, 100, 120]) {
        const golden = spawnAt(turn, seed).filter((c) => c.kind === 'core' && c.golden);
        expect(golden.length, `seed ${seed} turn ${turn}`).toBe(turn % 10 === 0 ? 1 : 0);
      }
    }
  });

  it('GEN-03 heavy blocks appear at roughly min(0.10 + turn/400, 0.35)', () => {
    let heavy = 0;
    let total = 0;
    for (let seed = 0; seed < 3000; seed++) {
      for (const c of spawnAt(40, seed)) {
        if (c.kind !== 'block' || c.type === 'steel') continue;
        total++;
        if (c.hp === 80 || c.hp === 120) heavy++;
      }
    }
    expect(heavy / total).toBeGreaterThan(0.17);
    expect(heavy / total).toBeLessThan(0.23);
    expect(spawnAt(1, 3).map(formatCell).length).toBe(9);
  });
});
