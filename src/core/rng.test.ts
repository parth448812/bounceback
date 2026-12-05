import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { chance, nextFloat, nextU32, randInt, seedRng, shuffleInPlace, type RngState } from './rng';

function draw(s: RngState, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(nextU32(s));
  return out;
}

describe('rng (sfc32 seeded by splitmix32)', () => {
  it('RNG-01 the same seed gives the same 1 000 outputs', () => {
    expect(draw(seedRng(42), 1000)).toEqual(draw(seedRng(42), 1000));
  });

  it('RNG-02 seeds 1 and 2 differ in at least 9 of the first 10 outputs', () => {
    const a = draw(seedRng(1), 10);
    const b = draw(seedRng(2), 10);
    let differ = 0;
    for (let i = 0; i < 10; i++) if (a[i] !== b[i]) differ++;
    expect(differ).toBeGreaterThanOrEqual(9);
  });

  it('RNG-03 nextFloat stays in [0, 1) over 100 000 draws', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), (seed) => {
        const s = seedRng(seed);
        for (let i = 0; i < 500; i++) {
          const f = nextFloat(s);
          if (!(f >= 0 && f < 1)) return false;
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });

  it('RNG-04 randInt(0, 6) stays in range and hits every value within 10 000 draws', () => {
    const s = seedRng(7);
    const seen = new Set<number>();
    for (let i = 0; i < 10_000; i++) {
      const v = randInt(s, 0, 6);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(6);
      seen.add(v);
    }
    expect(seen.size).toBe(7);
  });

  it('RNG-05 shuffleInPlace returns a permutation', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.array(fc.integer(), { maxLength: 40 }),
        (seed, arr) => {
          const copy = arr.slice();
          const out = shuffleInPlace(seedRng(seed), copy);
          expect(out).toBe(copy);
          expect(copy.slice().sort((x, y) => x - y)).toEqual(arr.slice().sort((x, y) => x - y));
        },
      ),
      { numRuns: 200 },
    );
  });

  it('RNG-06 serialized state resumes the exact sequence', () => {
    const s = seedRng(99);
    draw(s, 500);
    const saved = JSON.parse(JSON.stringify(s)) as RngState;
    expect(draw(saved, 100)).toEqual(draw(s, 100));
  });

  it('RNG-07 known-answer vector for seed 42', () => {
    const s = seedRng(42);
    expect(s.every((v) => Number.isInteger(v) && v >= 0 && v <= 0xffffffff)).toBe(true);
    expect(draw(s, 5)).toEqual(KAT_SEED_42);
  });

  it('RNG-08 drawing from rngPieces leaves rngBoard untouched (stream independence)', () => {
    const seed = 1234;
    const boardA = seedRng(seed);
    const piecesA = seedRng((seed ^ 0x9e3779b9) >>> 0);
    const boardB = seedRng(seed);
    draw(piecesA, 1000);
    expect(draw(boardA, 50)).toEqual(draw(boardB, 50));
    expect(draw(seedRng(seed), 10)).not.toEqual(draw(seedRng((seed ^ 0x9e3779b9) >>> 0), 10));
  });

  it('RNG-04 chance(p) is a Bernoulli draw with edge cases 0 and 1', () => {
    const s = seedRng(5);
    let hits = 0;
    for (let i = 0; i < 10_000; i++) {
      expect(chance(s, 0)).toBe(false);
      expect(chance(s, 1)).toBe(true);
      if (chance(s, 0.25)) hits++;
    }
    expect(hits / 10_000).toBeGreaterThan(0.23);
    expect(hits / 10_000).toBeLessThan(0.27);
  });
});

// Recorded from the reference implementation at M1 (independently cross-checked).
const KAT_SEED_42: number[] = [3825871779, 1851418855, 1383259262, 890322987, 2796912455];
