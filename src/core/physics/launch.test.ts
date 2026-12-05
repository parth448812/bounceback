import { describe, expect, it } from 'vitest';
import { isValidAim } from './launch';

// Test-only trig helper (Test Plan §3).
function dirFromDegrees(deg: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return { x: Math.cos(rad), y: -Math.sin(rad) };
}

describe('isValidAim', () => {
  it('AIM-01 rejects horizontal, downward and shallow aims', () => {
    expect(isValidAim({ x: 1, y: 0 })).toBe(false);
    expect(isValidAim({ x: 0, y: 1 })).toBe(false);
    expect(isValidAim({ x: -1, y: 0.2 })).toBe(false);
  });

  it('AIM-02 accepts 8° and 172°, rejects 7.99° and 172.01°', () => {
    expect(isValidAim(dirFromDegrees(8))).toBe(true);
    expect(isValidAim(dirFromDegrees(172))).toBe(true);
    expect(isValidAim(dirFromDegrees(7.99))).toBe(false);
    expect(isValidAim(dirFromDegrees(172.01))).toBe(false);
  });

  it('AIM-02 is scale-free and rejects zero and non-finite vectors', () => {
    expect(isValidAim({ x: 0, y: -1e-6 })).toBe(true);
    expect(isValidAim({ x: 300, y: -500 })).toBe(true);
    expect(isValidAim({ x: 0, y: 0 })).toBe(false);
    expect(isValidAim({ x: Number.NaN, y: -1 })).toBe(false);
    expect(isValidAim({ x: 0, y: Number.NEGATIVE_INFINITY })).toBe(false);
  });
});
