import { describe, expect, it } from 'vitest';
import {
  FLOAT_CAP,
  FLOAT_MS,
  FloatTexts,
  SHAKE_MAX,
  SHAKE_MS,
  SPARK_CAP,
  Shake,
  Sparks,
  DESAT_MS,
  IMPLODE_MS,
  PERF_WINDOW_MS,
  PerfMonitor,
  SQUASH_MS,
  breathe,
  desaturation,
  lossGrey,
  hitPulse,
  implode,
  sparkCount,
  squash,
} from './juice';

interface Seen {
  x: number;
  y: number;
  a: number;
}
function sparksAt(s: Sparks, now: number): Seen[] {
  const out: Seen[] = [];
  s.each(now, (x, y, a) => out.push({ x, y, a }));
  return out;
}

describe('juice helpers (GDD §11)', () => {
  it('FX-08 Sparks: n sparks from the origin, evenly spread, bounded, gone after their life', () => {
    const s = new Sparks();
    s.burst(400, 600, 10, 500, 300, 0xffffff, 6, 1000);
    const t0 = sparksAt(s, 1000);
    expect(t0).toHaveLength(10);
    for (const p of t0) {
      expect(p.x).toBeCloseTo(400, 6);
      expect(p.y).toBeCloseTo(600, 6);
      expect(p.a).toBeCloseTo(1, 6);
    }
    const mid = sparksAt(s, 1150);
    const reach = (500 * 300) / 1000;
    let mx = 0;
    let my = 0;
    for (const p of mid) {
      expect(Math.hypot(p.x - 400, p.y - 600)).toBeLessThanOrEqual(reach + 1e-6);
      expect(Math.hypot(p.x - 400, p.y - 600)).toBeGreaterThan(0);
      expect(p.a).toBeGreaterThan(0);
      expect(p.a).toBeLessThan(1);
      mx += p.x / mid.length;
      my += p.y / mid.length;
    }
    expect(Math.hypot(mx - 400, my - 600)).toBeLessThan(0.35 * reach);
    expect(sparksAt(s, 1300)).toHaveLength(0);
    for (let i = 0; i < 40; i++) s.burst(0, 0, 10, 100, 1000, 0, 4, 2000);
    expect(sparksAt(s, 2000)).toHaveLength(SPARK_CAP);
    expect(SPARK_CAP).toBe(256);
  });

  it('FX-09 Shake decays, is capped and is off under Reduced motion', () => {
    const sh = new Shake();
    const o = { x: 0, y: 0 };
    expect(sh.offset(0, o)).toEqual({ x: 0, y: 0 });
    sh.kick(8, 100);
    sh.offset(100, o);
    expect(Math.hypot(o.x, o.y)).toBeLessThanOrEqual(8 + 1e-9);
    expect(Math.hypot(o.x, o.y)).toBeGreaterThan(0);
    sh.offset(100 + SHAKE_MS, o);
    expect(Math.hypot(o.x, o.y)).toBe(0);
    for (let i = 0; i < 10; i++) sh.kick(10, 500);
    sh.offset(500, o);
    expect(Math.hypot(o.x, o.y)).toBeLessThanOrEqual(SHAKE_MAX + 1e-9);
    expect(SHAKE_MAX).toBe(18);
    sh.reduced = true;
    sh.kick(10, 600);
    expect(sh.offset(600, o)).toEqual({ x: 0, y: 0 });
  });

  it('FX-10 FloatTexts rise 60 units and fade over 600 ms; at most 8', () => {
    const f = new FloatTexts();
    f.spawn(300, 500, '+1', 0xffffff, 0);
    const seen: { x: number; y: number; a: number; text: string }[] = [];
    const at = (now: number) => {
      seen.length = 0;
      f.each(now, (x, y, a, text) => seen.push({ x, y, a, text }));
      return seen;
    };
    expect(at(0)).toEqual([{ x: 300, y: 500, a: 1, text: '+1' }]);
    const end = at(FLOAT_MS - 0.001)[0];
    expect(end?.y).toBeCloseTo(440, 1);
    expect(end?.a).toBeCloseTo(0, 2);
    expect(at(FLOAT_MS)).toHaveLength(0);
    for (let i = 0; i < 12; i++) f.spawn(i, 0, String(i), 0, 1000);
    expect(at(1000)).toHaveLength(FLOAT_CAP);
    expect(FLOAT_CAP).toBe(8);
    expect(seen.map((s) => s.text)).toContain('11');
  });

  it('FX-11 breathe and hitPulse stay in range; Reduced motion → 1', () => {
    for (let t = 0; t < 3000; t += 53) {
      const v = breathe(t, 3, false);
      expect(v).toBeGreaterThanOrEqual(0.92 - 1e-9);
      expect(v).toBeLessThanOrEqual(1.08 + 1e-9);
      expect(breathe(t, 3, true)).toBe(1);
    }
    expect(breathe(500, 1, false)).not.toBeCloseTo(breathe(500, 2, false), 3);
    expect(hitPulse(99, 100, false)).toBe(1);
    expect(hitPulse(140, 100, false)).toBeCloseTo(1.06, 9);
    expect(hitPulse(180, 100, false)).toBe(1);
    expect(hitPulse(140, 100, true)).toBe(1);
  });

  it('FX-14 squash: a bumper hit squashes it for 60 ms (wide and short at the middle), 1×1 outside; Reduced motion → 1×1', () => {
    expect(SQUASH_MS).toBe(60);
    const out = { sx: 0, sy: 0 };
    squash(99, 100, false, out);
    expect(out).toEqual({ sx: 1, sy: 1 });
    squash(130, 100, false, out);
    expect(out.sx).toBeCloseTo(1.15, 9);
    expect(out.sy).toBeCloseTo(0.85, 9);
    squash(160, 100, false, out);
    expect(out).toEqual({ sx: 1, sy: 1 });
    squash(130, 100, true, out);
    expect(out).toEqual({ sx: 1, sy: 1 });
  });

  it('FX-15 finale: the Core implodes (scale 1 → 0, ring grows, both fade) over IMPLODE_MS; a loss desaturates 0 → 1 over 400 ms; Reduced motion → instant', () => {
    expect(IMPLODE_MS).toBe(500);
    expect(DESAT_MS).toBe(400);
    const o = { core: 0, ring: 0, alpha: 0 };
    implode(0, 0, false, o);
    expect(o).toEqual({ core: 1, ring: 0, alpha: 1 });
    let lastCore = 1;
    let lastRing = 0;
    for (let t = 25; t <= IMPLODE_MS; t += 25) {
      implode(t, 0, false, o);
      expect(o.core).toBeLessThanOrEqual(lastCore);
      expect(o.ring).toBeGreaterThanOrEqual(lastRing);
      lastCore = o.core;
      lastRing = o.ring;
    }
    expect(o.core).toBe(0);
    expect(o.alpha).toBe(0);
    implode(10, 0, true, o);
    expect(o.core).toBe(0);
    expect(desaturation(-1, 0, false)).toBe(0);
    expect(desaturation(200, 0, false)).toBeGreaterThan(0.5);
    expect(desaturation(200, 0, false)).toBeLessThan(1);
    expect(desaturation(400, 0, false)).toBe(1);
    expect(desaturation(5000, 0, false)).toBe(1);
    expect(desaturation(0, 0, true)).toBe(1);
  });

  it('FX-17 lossGrey: the loss fade only while the run is LOST, cleared after a Continue', () => {
    expect(lossGrey(200, 0, 'LOST', false)).toBe(desaturation(200, 0, false));
    expect(lossGrey(5000, 0, 'LOST', false)).toBe(1);
    expect(lossGrey(5000, 0, 'AIMING', false)).toBe(0);
    expect(lossGrey(5000, 0, 'RESOLVING', true)).toBe(0);
    expect(lossGrey(5000, -1, 'LOST', false)).toBe(0);
  });

  it('FX-16 PerfMonitor: performance mode turns on once the average frame over a 3 s window exceeds 20 ms and stays on; long gaps are ignored; forced on for TV; sparkCount scales bursts by 0.3', () => {
    expect(PERF_WINDOW_MS).toBe(3000);
    const fast = new PerfMonitor(false);
    let t = 0;
    for (let i = 0; i < 600; i++) fast.frame((t += 16.7));
    expect(fast.on).toBe(false);
    // One 2 s gap (backgrounded tab) doesn't count.
    fast.frame((t += 2000));
    for (let i = 0; i < 10; i++) fast.frame((t += 16.7));
    expect(fast.on).toBe(false);

    const slow = new PerfMonitor(false);
    t = 0;
    let flipped = -1;
    for (let i = 0; i < 200; i++) {
      slow.frame((t += 25));
      if (slow.on && flipped < 0) flipped = t;
    }
    expect(flipped).toBeGreaterThanOrEqual(3000);
    expect(flipped).toBeLessThanOrEqual(3100);
    for (let i = 0; i < 600; i++) slow.frame((t += 8));
    expect(slow.on).toBe(true);

    // A brief hitch inside a fast window doesn't flip it.
    const hitch = new PerfMonitor(false);
    t = 0;
    for (let i = 0; i < 400; i++) hitch.frame((t += i % 60 === 0 ? 150 : 16.7));
    expect(hitch.on).toBe(false);

    expect(new PerfMonitor(true).on).toBe(true);
    expect(sparkCount(10, false)).toBe(10);
    expect(sparkCount(10, true)).toBe(3);
    expect(sparkCount(1, true)).toBe(1);
  });
});
