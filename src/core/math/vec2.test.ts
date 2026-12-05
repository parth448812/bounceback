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
        expect(Math.abs(length(r) - length(v))).toBeLessThanOrEqual(1e-9 * scale);
        const back = reflect(r, n);
        expect(Math.abs(back.x - v.x)).toBeLessThanOrEqual(1e-9 * scale);
        expect(Math.abs(back.y - v.y)).toBeLessThanOrEqual(1e-9 * scale);
        expect(dot(r, n)).toBeCloseTo(-dot(v, n), 6);
      }),
      { numRuns: 200 },
    );
  });
});
