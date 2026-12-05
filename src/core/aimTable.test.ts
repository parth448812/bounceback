import { describe, expect, it } from 'vitest';
import { AIM_TABLE, isValidAim, type Vec2 } from './index';

// Test-only trig (allowed in tests, never in core; Test Plan §3 dirFromDegrees).
const DEG = Math.PI / 180;

function at(i: number): Vec2 {
  const v = AIM_TABLE[i];
  if (v === undefined) throw new Error(`AIM_TABLE[${i}] missing`);
  return v;
}

describe('AIM_TABLE', () => {
  it('AIMT-01 has 329 unit vectors that all point upward', () => {
    expect(AIM_TABLE.length).toBe(329);
    for (let i = 0; i < AIM_TABLE.length; i++) {
      const v = at(i);
      expect(Math.abs(Math.sqrt(v.x * v.x + v.y * v.y) - 1)).toBeLessThanOrEqual(1e-15);
      expect(v.y).toBeLessThan(0);
    }
  });

  it('AIMT-02 starts at 8°, is straight up at 164, and ends at 172°', () => {
    const first = at(0);
    expect(first.x).toBeCloseTo(Math.cos(8 * DEG), 9);
    expect(first.y).toBeCloseTo(-Math.sin(8 * DEG), 9);

    const mid = at(164);
    expect(mid.x).toBe(0);
    expect(mid.y).toBe(-1);

    const last = at(328);
    expect(last.x).toBeCloseTo(-Math.cos(8 * DEG), 9);
    expect(last.y).toBeCloseTo(-Math.sin(8 * DEG), 9);
  });

  it('AIMT-03 angles strictly increase (cross products share one sign)', () => {
    let sign = 0;
    for (let i = 0; i + 1 < AIM_TABLE.length; i++) {
      const a = at(i);
      const b = at(i + 1);
      const cross = a.x * b.y - a.y * b.x;
      expect(cross).not.toBe(0);
      const s = Math.sign(cross);
      if (sign === 0) sign = s;
      expect(s).toBe(sign);
    }
    expect(sign).not.toBe(0);
  });

  it('AIMT-04 is exactly mirror-symmetric and every entry passes isValidAim', () => {
    for (let i = 0; i < AIM_TABLE.length; i++) {
      const a = at(i);
      const m = at(328 - i);
      // x + (−x) is exactly 0 only for an exact negation; this also accepts 0 / −0 at entry 164.
      expect(a.x + m.x).toBe(0);
      expect(a.y).toBe(m.y);
      expect(isValidAim(a)).toBe(true);
    }
  });
});
