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
  const row: Cell[] = Array.from({ length: 7 }, () => EMPTY);
  spawnRow(turn, seedRng(seed), row, 0, 1);
  return row;
}

describe('row generator (GDD RULE-GEN-01..04, square-only until M4)', () => {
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

  it('GEN-02 block count within the clamp formula, exactly one ring, ≤ 7 entities, ids sequential', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.integer({ min: 1, max: 400 }),
        (seed, turn) => {
          const row: Cell[] = Array.from({ length: 7 }, () => EMPTY);
          const next = spawnRow(turn, seedRng(seed), row, 0, 100);
          const blocks = row.filter((c) => c.kind === 'block').length;
          const rings = row.filter((c) => c.kind === 'pickup' && c.type === 'ring').length;
          const bonus = Math.floor(turn / 20);
          expect(blocks).toBeGreaterThanOrEqual(Math.min(Math.max(2 + bonus, 2), 6));
          expect(blocks).toBeLessThanOrEqual(Math.min(Math.max(4 + bonus, 2), 6));
          expect(rings).toBe(1);
          const ents = row.filter((c) => c.kind !== 'empty');
          expect(ents.length).toBeLessThanOrEqual(7);
          expect(next).toBe(100 + ents.length);
          expect(ents.map((c) => c.id).sort((a, b) => a - b)).toEqual(ents.map((_, i) => 100 + i));
        },
      ),
      { numRuns: 200 },
    );
  });

  it('GEN-03 every block is a square with HP turn or 2·turn and maxHp = hp', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.integer({ min: 1, max: 400 }),
        (seed, turn) => {
          for (const c of spawnAt(turn, seed)) {
            if (c.kind !== 'block') continue;
            expect(c.type).toBe('square');
            expect(c.shape).toBe('square');
            expect([turn, 2 * turn]).toContain(c.hp);
            expect(c.maxHp).toBe(c.hp);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('GEN-03 heavy blocks appear at roughly min(0.10 + turn/400, 0.35)', () => {
    let heavy = 0;
    let total = 0;
    for (let seed = 0; seed < 3000; seed++) {
      for (const c of spawnAt(40, seed)) {
        if (c.kind !== 'block') continue;
        total++;
        if (c.hp === 80) heavy++;
      }
    }
    expect(heavy / total).toBeGreaterThan(0.17);
    expect(heavy / total).toBeLessThan(0.23);
    expect(spawnAt(1, 3).map(formatCell).length).toBe(7);
  });
});
