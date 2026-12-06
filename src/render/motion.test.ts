import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DOT_GAP,
  LAND_MS,
  Motion,
  RECALL_MS,
  RECALL_STAGGER_MS,
  SLIDE_MS,
  easeInOutCubic,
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
