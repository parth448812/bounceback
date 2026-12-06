import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BallTrail,
  DANGER_PERIOD_MS,
  DOT_GAP,
  LAND_MS,
  Motion,
  RECALL_MS,
  RECALL_STAGGER_MS,
  SLIDE_MS,
  TRAIL_MAX,
  TRAIL_JUMP,
  TRAIL_SPACING,
  TrailBuffer,
  trailDot,
  trailStyle,
  easeInOutCubic,
  dangerPulse,
  easeOutCubic,
  guideDots,
  type Sprite,
} from './motion';

const LAUNCH = { x: 450, y: 1188 };

function glides(m: Motion, now: number): Sprite[] {
  const out: Sprite[] = [];
  const n = m.glides(now, out);
  return out.slice(0, n);
}

describe('motion helpers (GDD §11)', () => {
  it('FX-01 easing curves map 0→0 and 1→1, are monotone and clamp', () => {
    for (const f of [easeOutCubic, easeInOutCubic]) {
      expect(f(0)).toBe(0);
      expect(f(1)).toBe(1);
      expect(f(-2)).toBe(0);
      expect(f(3)).toBe(1);
      fc.assert(
        fc.property(
          fc.double({ min: 0, max: 1, noNaN: true }),
          fc.double({ min: 0, max: 1, noNaN: true }),
          (a, b) => (a <= b ? f(a) <= f(b) + 1e-12 : f(b) <= f(a) + 1e-12),
        ),
      );
    }
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 12);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });

  it('FX-02 recalled balls glide to the launch point, eased, staggered, fading at the end', () => {
    const m = new Motion();
    m.recall(
      [
        { x: 100, y: 200 },
        { x: 800, y: 600 },
        { x: 300, y: 900 },
      ],
      LAUNCH,
      1000,
    );
    const start = glides(m, 1000);
    expect(start).toHaveLength(3);
    expect(start[0]).toEqual({ x: 100, y: 200, alpha: 1 });
    // Ball 0 has no delay: its midpoint follows easeInOut (0.5 → halfway).
    const mid = glides(m, 1000 + RECALL_MS / 2)[0];
    expect(mid?.x).toBeCloseTo((100 + 450) / 2, 9);
    expect(mid?.y).toBeCloseTo((200 + 1188) / 2, 9);
    expect(mid?.alpha).toBe(1);
    // Fading in the last fifth.
    const late = glides(m, 1000 + RECALL_MS * 0.9)[0];
    expect(late?.alpha).toBeGreaterThan(0);
    expect(late?.alpha).toBeLessThan(1);
    // The last ball is delayed by at most the total stagger.
    const lastAtDelay = glides(m, 1000 + RECALL_MS);
    expect(lastAtDelay).toHaveLength(2);
    expect(glides(m, 1000 + RECALL_MS + RECALL_STAGGER_MS)).toHaveLength(0);
  });

  it('FX-02 a big recall keeps its total stagger within the cap', () => {
    const m = new Motion();
    const from = Array.from({ length: 200 }, (_, i) => ({ x: i * 4, y: 300 }));
    m.recall(from, LAUNCH, 0);
    expect(glides(m, RECALL_MS + RECALL_STAGGER_MS)).toHaveLength(0);
  });

  it('FX-03 a landed ball slides along the floor to the next launch x', () => {
    const m = new Motion();
    m.land(100, 700, LAUNCH.y, 50);
    expect(glides(m, 50)[0]).toEqual({ x: 100, y: LAUNCH.y, alpha: 1 });
    const mid = glides(m, 50 + LAND_MS / 2)[0];
    expect(mid?.y).toBe(LAUNCH.y);
    expect(mid?.x).toBeGreaterThan(400); // ease-out: past halfway at half time
    expect(glides(m, 50 + LAND_MS)).toHaveLength(0);
  });

  it('FX-04 the row slide offset eases from −100 to 0 and restarts on a new advance', () => {
    const m = new Motion();
    expect(m.slideOffset(0)).toBe(0);
    m.advance(1000);
    expect(m.slideOffset(1000)).toBe(-100);
    const half = m.slideOffset(1000 + SLIDE_MS / 2);
    expect(half).toBeGreaterThan(-50);
    expect(half).toBeLessThan(0);
    expect(m.slideOffset(1000 + SLIDE_MS)).toBe(0);
    expect(m.slideOffset(5000)).toBe(0);
    m.advance(6000);
    expect(m.slideOffset(6000)).toBe(-100);
  });

  it('FX-05 reduced motion: no glides, no slide, a still guide', () => {
    const m = new Motion(true);
    m.recall([{ x: 1, y: 2 }], LAUNCH, 0);
    m.land(1, 2, 3, 0);
    m.advance(0);
    expect(glides(m, 0)).toHaveLength(0);
    expect(m.slideOffset(0)).toBe(0);
    expect(m.guidePhase(12345)).toBe(0);
    m.reduced = false;
    expect(m.guidePhase(500)).toBeGreaterThan(0);
    expect(m.guidePhase(500)).toBeLessThan(DOT_GAP);
  });

  it('FX-06 guide dots are evenly spaced across bounces, skip portal jumps, and taper', () => {
    const points = [
      { x: 0, y: 1000 },
      { x: 0, y: 900 },
      { x: 100, y: 900 },
      { x: 500, y: 500 }, // portal jump (index 4) from here …
      { x: 600, y: 500 }, // … to here
      { x: 600, y: 300 },
    ];
    const g = guideDots(points, [4], 0);
    // Spacing measured along the drawn path (the jump segment doesn't count).
    expect(g.dots[0]).toMatchObject({ x: 0, y: 1000 });
    expect(g.dots[1]).toMatchObject({ x: 0, y: 1000 - DOT_GAP });
    for (const d of g.dots) {
      const onJump = Math.abs(d.y - 500) < 1e-9 && d.x > 500 + 1e-9 && d.x < 600 - 1e-9;
      expect(onJump).toBe(false);
    }
    for (let i = 1; i < g.dots.length; i++) {
      const a = g.dots[i - 1];
      const b = g.dots[i];
      expect(b?.r).toBeLessThanOrEqual(a?.r ?? 0);
      expect(b?.a).toBeLessThanOrEqual(a?.a ?? 0);
    }
    // Bounce rings at interior points, but not at either end of the portal jump.
    expect(g.bounces).toEqual([
      { x: 0, y: 900 },
      { x: 100, y: 900 },
    ]);
    expect(g.end).toEqual({ x: 600, y: 300 });
    // The phase moves every dot forward along the path.
    const shifted = guideDots(points, [4], 10);
    expect(shifted.dots[0]).toMatchObject({ x: 0, y: 990 });
    expect(guideDots([], [], 0)).toEqual({ dots: [], bounces: [], end: null });
  });
});

describe('ball interpolation and danger pulse', () => {
  const ball = (x: number, y: number, alive = true) => ({ x, y, alive });

  it('FX-07 BallTrail lerps from the previous tick and snaps new or teleported balls', () => {
    const t = new BallTrail();
    const out = { x: 0, y: 0 };
    const prev = [ball(100, 1000), ball(0, 0, false), ball(300, 500)];
    t.capture(prev);
    const c0 = ball(112, 990);
    const c1 = ball(450, 1188);
    const c2 = ball(700, 200);
    expect(t.at(0, c0, 0, out)).toEqual({ x: 100, y: 1000 });
    expect(t.at(0, c0, 1, out)).toEqual({ x: 112, y: 990 });
    expect(t.at(0, c0, 0.5, out)).toEqual({ x: 106, y: 995 });
    // Not alive at the previous tick (just launched): drawn where it is.
    expect(t.at(1, c1, 0.25, out)).toEqual({ x: 450, y: 1188 });
    // Moved > 30 units in one tick (portal jump): drawn where it is.
    expect(t.at(2, c2, 0.25, out)).toEqual({ x: 700, y: 200 });
    // An index never captured is drawn where it is.
    expect(t.at(7, ball(5, 6), 0.5, out)).toEqual({ x: 5, y: 6 });
    // A shorter list later marks the missing slots as not alive.
    t.capture([ball(1, 1)]);
    expect(t.at(2, ball(10, 10), 0, out)).toEqual({ x: 10, y: 10 });
  });

  it('DNG-02 dangerPulse stays in [0.35, 1], peaks at 0 and repeats every 800 ms', () => {
    expect(dangerPulse(0, false)).toBeCloseTo(1, 9);
    expect(dangerPulse(DANGER_PERIOD_MS, false)).toBeCloseTo(1, 9);
    expect(dangerPulse(DANGER_PERIOD_MS / 2, false)).toBeCloseTo(0.35, 9);
    expect(DANGER_PERIOD_MS).toBe(800);
    for (let t = 0; t < 2000; t += 37) {
      const v = dangerPulse(t, false);
      expect(v).toBeGreaterThanOrEqual(0.35 - 1e-9);
      expect(v).toBeLessThanOrEqual(1 + 1e-9);
      expect(dangerPulse(t + DANGER_PERIOD_MS, false)).toBeCloseTo(v, 9);
      expect(dangerPulse(t, true)).toBe(1);
    }
  });
});

describe('ball trails (GDD §13, Tech Spec §7.5)', () => {
  it('FX-12 keeps a position only after 14 units of travel, newest first, capped by length', () => {
    const t = new TrailBuffer(2);
    t.push(0, 0, 0, 3);
    expect(t.count(0)).toBe(1);
    t.push(0, 10, 0, 3); // 10 < 14: ignored
    expect(t.count(0)).toBe(1);
    t.push(0, 14, 0, 3);
    t.push(0, 28, 0, 3);
    t.push(0, 42, 0, 3);
    expect(t.count(0)).toBe(3);
    expect([t.x(0, 0), t.x(0, 1), t.x(0, 2)]).toEqual([42, 28, 14]);
    expect(t.y(0, 0)).toBe(0);
    // Slots are independent.
    expect(t.count(1)).toBe(0);
    t.push(1, 5, 5, 3);
    expect(t.count(1)).toBe(1);
    t.clear(0);
    expect(t.count(0)).toBe(0);
    expect(t.count(1)).toBe(1);
    // Never more than TRAIL_MAX, whatever length asks for.
    for (let i = 0; i < 30; i++) t.push(1, 5 + i * 20, 5, 99);
    expect(t.count(1)).toBe(TRAIL_MAX);
    expect(TRAIL_MAX).toBe(10);
    expect(TRAIL_SPACING).toBe(14);
  });

  it('FX-12 fills in every 14 units when the ball moved further in one frame; a long jump restarts', () => {
    const t = new TrailBuffer(1);
    t.push(0, 0, 0, 10);
    t.push(0, 70, 0, 10); // a slow frame: 5 positions at 14, 28, 42, 56, 70
    expect(t.count(0)).toBe(6);
    expect([t.x(0, 0), t.x(0, 1), t.x(0, 4), t.x(0, 5)]).toEqual([70, 56, 14, 0]);
    t.push(0, 70, 30, 10); // 30 units down: 2 more, along the segment
    expect([t.y(0, 0), t.y(0, 1)]).toEqual([28, 14]);
    // Further than TRAIL_JUMP (a portal): the trail restarts at the new position.
    t.push(0, 70 + TRAIL_JUMP + 1, 30, 10);
    expect(t.count(0)).toBe(1);
    expect(t.x(0, 0)).toBe(70 + TRAIL_JUMP + 1);
  });

  it('FX-12 grows to more slots, keeping what it had', () => {
    const t = new TrailBuffer(1);
    t.push(0, 3, 4, 5);
    t.ensure(40);
    t.push(39, 1, 1, 5);
    expect(t.count(39)).toBe(1);
    expect([t.x(0, 0), t.y(0, 0)]).toEqual([3, 4]);
  });

  it('FX-12 trailDot: alpha and scale fall with k and stay in (0, 1]', () => {
    const o = { alpha: 0, scale: 0 };
    for (const n of [1, 6, 10]) {
      let pa = 2;
      let ps = 2;
      for (let k = 1; k <= n; k++) {
        trailDot(k, n, o);
        expect(o.alpha).toBeGreaterThan(0);
        expect(o.alpha).toBeLessThanOrEqual(1);
        expect(o.scale).toBeGreaterThan(0);
        expect(o.scale).toBeLessThanOrEqual(1);
        expect(o.alpha).toBeLessThan(pa);
        expect(o.scale).toBeLessThan(ps);
        pa = o.alpha;
        ps = o.scale;
      }
    }
    trailDot(1, 6, o);
    expect(o.alpha).toBeCloseTo(0.55 * (1 - 1 / 7));
    expect(o.scale).toBeCloseTo(1 - 0.55 / 7);
  });
});

describe('trail styles (GDD §13, Tech Spec §7.5)', () => {
  const st = () => ({ alpha: 0, scale: 0, rotation: 0, side: 0, color: 0 });
  const plain = { length: 8 };

  it('FX-13 a plain trail matches trailDot; size scales; palette index cycles', () => {
    const o = st();
    const d = { alpha: 0, scale: 0 };
    for (let k = 1; k <= 8; k++) {
      trailStyle(plain, k, 8, 1234, false, o);
      trailDot(k, 8, d);
      expect(o.alpha).toBeCloseTo(d.alpha);
      expect(o.scale).toBeCloseTo(d.scale);
      expect(o.side).toBe(0);
      expect(o.rotation).toBe(0);
      expect(o.color).toBe(k - 1);
    }
    trailStyle({ length: 8, size: 2 }, 1, 8, 0, false, o);
    trailDot(1, 8, d);
    expect(o.scale).toBeCloseTo(2 * d.scale);
  });

  it('FX-13 grow makes older dots bigger; zigzag alternates; drift stays bounded', () => {
    const o = st();
    let prev = 0;
    for (let k = 1; k <= 8; k++) {
      trailStyle({ length: 8, grow: true }, k, 8, 0, false, o);
      expect(o.scale).toBeGreaterThan(prev);
      prev = o.scale;
    }
    const sides: number[] = [];
    for (let k = 1; k <= 6; k++) {
      trailStyle({ length: 8, zigzag: 9 }, k, 8, 0, false, o);
      sides.push(Math.sign(o.side));
      expect(Math.abs(o.side)).toBeCloseTo(9);
    }
    expect(sides).toEqual([1, -1, 1, -1, 1, -1]);
    for (let k = 1; k <= 10; k++)
      for (const now of [0, 333, 5000]) {
        trailStyle({ length: 10, drift: 6 }, k, 10, now, false, o);
        expect(Math.abs(o.side)).toBeLessThanOrEqual(6);
      }
  });

  it('FX-13 spin turns with time and flicker dims; Reduced motion stops both', () => {
    const a = st();
    const b = st();
    trailStyle({ length: 8, spin: 1 }, 2, 8, 0, false, a);
    trailStyle({ length: 8, spin: 1 }, 2, 8, 250, false, b);
    expect(b.rotation - a.rotation).toBeCloseTo(Math.PI / 2);
    trailStyle({ length: 8, spin: 1 }, 2, 8, 250, true, b);
    expect(b.rotation).toBe(a.rotation - 0); // the time part is gone
    const base = st();
    trailStyle(plain, 3, 8, 0, false, base);
    const seen = new Set<number>();
    for (let now = 0; now < 1000; now += 37) {
      trailStyle({ length: 8, flicker: true }, 3, 8, now, false, a);
      expect(a.alpha).toBeGreaterThan(0);
      expect(a.alpha).toBeLessThanOrEqual(base.alpha + 1e-9);
      seen.add(Math.round(a.alpha * 1000));
      trailStyle({ length: 8, flicker: true }, 3, 8, now, true, b);
      expect(b.alpha).toBeCloseTo(base.alpha);
    }
    expect(seen.size).toBeGreaterThan(3);
  });
});
