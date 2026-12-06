import { describe, expect, it } from 'vitest';
import type { SfxId } from './types';
import { SFX, SFX_IDS, SFX_RATE, renderSfx, sfxBytes } from './synth';

const ALL: SfxId[] = [
  'hit',
  'pop',
  'boing',
  'ring',
  'coin',
  'laser',
  'boom',
  'boost',
  'split',
  'portal',
  'core',
  'ability',
];

describe('synthesized sound effects (GDD §14)', () => {
  it('SFX-01 every SfxId has a sound, at most 14, each 30–900 ms, peak in (0.05, 1], no clicks, deterministic, ≤ 150 KB of 16-bit samples in all', () => {
    expect([...SFX_IDS].sort()).toEqual([...ALL].sort());
    expect(SFX_IDS.length).toBeLessThanOrEqual(14);
    let total = 0;
    for (const id of SFX_IDS) {
      const a = renderSfx(SFX[id], SFX_RATE);
      const ms = (a.length / SFX_RATE) * 1000;
      expect(ms, id).toBeGreaterThanOrEqual(30);
      expect(ms, id).toBeLessThanOrEqual(900);
      let peak = 0;
      for (const v of a) {
        expect(Number.isFinite(v)).toBe(true);
        peak = Math.max(peak, Math.abs(v));
      }
      expect(peak, id).toBeGreaterThan(0.05);
      expect(peak, id).toBeLessThanOrEqual(1);
      expect(Math.abs(a[0] ?? 1), id).toBeLessThan(0.02);
      expect(Math.abs(a[a.length - 1] ?? 1), id).toBeLessThan(0.02);
      expect(renderSfx(SFX[id], SFX_RATE)).toEqual(a);
      total += a.length;
    }
    expect(sfxBytes()).toBe(total * 2);
    expect(sfxBytes()).toBeLessThanOrEqual(150 * 1024);
  });
});
