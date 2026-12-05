import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { dot, length, normalize, reflect } from './vec2';

describe('vec2', () => {
  it('VEC-01 normalize((3,4)) = (0.6, 0.8); normalize((0,0)) = null', () => {
    expect(normalize({ x: 3, y: 4 })).toEqual({ x: 0.6, y: 0.8 });
    expect(normalize({ x: 0, y: 0 })).toBeNull();
    expect(normalize({ x: Number.NaN, y: 1 })).toBeNull();
  });

  it('VEC-02 reflect preserves length and is an involution', () => {
    const coord = fc.double({ min: -1000, max: 1000, noNaN: true });
    fc.assert(
      fc.property(coord, coord, coord, coord, (vx, vy, nx, ny) => {
        const n = normalize({ x: nx, y: ny });
        fc.pre(n !== null);
        const v = { x: vx, y: vy };
        const r = reflect(v, n);
        const scale = Math.max(1, length(v));
        expect(Math.abs(length(r) - length(v))).toBeLessThanOrEqual(1e-8 * scale);
        const back = reflect(r, n);
        expect(Math.abs(back.x - v.x)).toBeLessThanOrEqual(1e-8 * scale);
        expect(Math.abs(back.y - v.y)).toBeLessThanOrEqual(1e-8 * scale);
        expect(dot(r, n)).toBeCloseTo(-dot(v, n), 6);
      }),
      { numRuns: 200 },
    );
  });

  it('VEC-02 normalize returns a unit vector for subnormal and huge inputs', () => {
    // Regression: fast-check seed 353933773 found (0, 1.57e-162), whose squared length underflows.
    for (const v of [
      { x: 0, y: 1.5717277847026288e-162 },
      { x: 3e-200, y: -4e-200 },
      { x: 5e-324, y: 0 },
      { x: 3e200, y: 4e200 },
      { x: -1.7e308, y: 1.7e308 },
    ]) {
      const n = normalize(v);
      expect(n).not.toBeNull();
      if (n === null) return;
      expect(Math.abs(length(n) - 1)).toBeLessThanOrEqual(1e-15);
      expect(Math.sign(n.x)).toBe(Math.sign(v.x));
      expect(Math.sign(n.y)).toBe(Math.sign(v.y));
    }
    const r = reflect(
      { x: 0, y: -1.0000000000000002e-8 },
      normalize({ x: 0, y: 1.5717277847026288e-162 }) ?? { x: 0, y: 0 },
    );
    expect(r).toEqual({ x: 0, y: 1.0000000000000002e-8 });
  });
});
