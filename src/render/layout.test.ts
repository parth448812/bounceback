import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  cellAtScreen,
  layout,
  screenToWorld,
  uiScale,
  worldToScreen,
  type Layout,
  type Rect,
} from './layout';

function overlaps(a: Rect, b: Rect): boolean {
  const e = 1e-9; // rects that touch can differ by a rounding error
  return a.x + e < b.x + b.w && b.x + e < a.x + a.w && a.y + e < b.y + b.h && b.y + e < a.y + a.h;
}
function inside(a: Rect, b: Rect): boolean {
  const e = 1e-9;
  return (
    a.x >= b.x - e && a.y >= b.y - e && a.x + a.w <= b.x + b.w + e && a.y + a.h <= b.y + b.h + e
  );
}

describe('phone layout (Tech Spec §7.2)', () => {
  it('LAY-01 440×956 with insets 62/34: board, tray and HUD do not overlap; aspect 0.75; centered', () => {
    const l = layout({ w: 440, h: 956 }, { top: 62, right: 0, bottom: 34, left: 0 }, 'phone');
    const rects = [l.hudRect, l.boardRect, l.trayRect, l.bottomBarRect];
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        if (!a || !b) throw new Error('missing rect');
        expect(overlaps(a, b), `rects ${i} and ${j}`).toBe(false);
      }
    const safe = { x: 0, y: 62, w: 440, h: 956 - 62 - 34 };
    for (const r of rects) expect(inside(r, safe)).toBe(true);
    expect(l.boardRect.w / l.boardRect.h).toBeCloseTo(0.75, 9);
    expect(l.boardRect.x + l.boardRect.w / 2).toBeCloseTo(220, 9);
    expect(l.boardRect.w).toBeCloseTo(900 * l.scale, 9);
    expect(l.boardRect.w).toBeLessThanOrEqual(440 - 24 + 1e-9);
    expect(l.hudRect.h).toBe(64);
    expect(l.trayRect.h).toBe(84);
    expect(l.bottomBarRect.h).toBe(96);
    expect(l.trayRect.y + l.trayRect.h).toBeCloseTo(l.bottomBarRect.y, 9);
  });

  it('LAY-02 375×667 fits with scale > 0.33', () => {
    const l = layout({ w: 375, h: 667 }, { top: 20, right: 0, bottom: 0, left: 0 }, 'phone');
    expect(l.scale).toBeGreaterThan(0.33);
    expect(l.boardRect.y).toBeGreaterThanOrEqual(l.hudRect.y + l.hudRect.h);
    expect(l.trayRect.y - (l.boardRect.y + l.boardRect.h)).toBeGreaterThanOrEqual(6 - 1e-9);
    expect(l.bottomBarRect.y + l.bottomBarRect.h).toBeLessThanOrEqual(667 + 1e-9);
  });

  it('LAY-03 (property) screenToWorld(worldToScreen(p)) ≈ p', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 320, max: 1400 }),
        fc.integer({ min: 560, max: 2000 }),
        fc.integer({ min: 0, max: 60 }),
        fc.integer({ min: 0, max: 40 }),
        fc.double({ min: -100, max: 800, noNaN: true }),
        fc.double({ min: -100, max: 1100, noNaN: true }),
        (w, h, top, bottom, x, y) => {
          const l = layout({ w, h }, { top, right: 0, bottom, left: 0 }, 'phone');
          const back = screenToWorld(l, worldToScreen(l, { x, y }));
          expect(Math.abs(back.x - x)).toBeLessThan(1e-9);
          expect(Math.abs(back.y - y)).toBeLessThan(1e-9);
        },
      ),
    );
  });

  it('LAY-03 cellAtScreen maps the board to cells and returns null outside it', () => {
    const l = layout({ w: 440, h: 956 }, { top: 62, right: 0, bottom: 34, left: 0 }, 'phone');
    expect(cellAtScreen(l, worldToScreen(l, { x: 150, y: 250 }))).toEqual({ row: 2, col: 1 });
    expect(cellAtScreen(l, worldToScreen(l, { x: 899, y: 1199 }))).toEqual({ row: 11, col: 8 });
    expect(cellAtScreen(l, worldToScreen(l, { x: -1, y: 50 }))).toBeNull();
    expect(cellAtScreen(l, worldToScreen(l, { x: 50, y: 1201 }))).toBeNull();
  });
});

const IPAD_INSETS = { top: 24, right: 0, bottom: 20, left: 0 };
const strips = (l: Layout): Rect[] => [l.hudRect, l.boardRect, l.trayRect, l.bottomBarRect];
function expectNoOverlaps(rects: Rect[], tag = ''): void {
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      if (!a || !b) throw new Error('missing rect');
      expect(overlaps(a, b), `${tag} rects ${i} and ${j}`).toBe(false);
    }
}

describe('iPad and other window sizes (GDD §10.4, Tech Spec §7.2)', () => {
  it('LAY-05 uiScale is 1 on phones and narrow windows, grows to 1.3 on iPad', () => {
    expect(uiScale(440, 956)).toBe(1);
    expect(uiScale(375, 667)).toBe(1);
    expect(uiScale(320, 1133)).toBe(1);
    expect(uiScale(820, 1180)).toBe(1.3);
    expect(uiScale(1180, 776)).toBe(1.14);
    expect(uiScale(744, 1089)).toBe(1.24);
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 4000 }), fc.integer({ min: 1, max: 4000 }), (w, h) => {
        const s = uiScale(w, h);
        expect(s).toBeGreaterThanOrEqual(1);
        expect(s).toBeLessThanOrEqual(1.3);
      }),
    );
  });

  it('LAY-06 iPad portrait 820×1180: the stack, scaled strips in one centered column', () => {
    const l = layout({ w: 820, h: 1180 }, IPAD_INSETS, 'phone');
    const s = 1.3;
    expect(l.arrangement).toBe('stack');
    expect(l.uiScale).toBe(s);
    expect(l.hudRect.h).toBeCloseTo(64 * s, 9);
    expect(l.trayRect.h).toBeCloseTo(84 * s, 9);
    expect(l.bottomBarRect.h).toBeCloseTo(96 * s, 9);
    expectNoOverlaps(strips(l));
    const safe = { x: 0, y: 24, w: 820, h: 1180 - 44 };
    for (const r of strips(l)) expect(inside(r, safe)).toBe(true);
    for (const r of [l.trayRect, l.bottomBarRect]) {
      expect(r.x).toBeCloseTo(l.hudRect.x, 9);
      expect(r.w).toBeCloseTo(l.hudRect.w, 9);
    }
    const mid = (r: Rect) => r.x + r.w / 2;
    expect(mid(l.hudRect)).toBeCloseTo(mid(l.boardRect), 9);
    expect(l.hudRect.w).toBeGreaterThanOrEqual(l.boardRect.w);
    expect(l.hudRect.w).toBeGreaterThanOrEqual(440 * s - 1e-9);
    expect(l.hudRect.w).toBeLessThan(820);
    expect(l.boardRect.w / l.boardRect.h).toBeCloseTo(0.75, 9);
    expect(l.boardRect.y - (l.hudRect.y + l.hudRect.h)).toBeGreaterThanOrEqual(14 * s - 1e-9);
    expect(l.trayRect.y - (l.boardRect.y + l.boardRect.h)).toBeGreaterThanOrEqual(14 * s - 1e-9);
    expect(l.scale).toBeGreaterThan(0.6);
  });

  it('LAY-07 iPad landscape 1180×820: full-height board with one side column', () => {
    const vp = { w: 1180, h: 820 };
    const l = layout(vp, IPAD_INSETS, 'phone');
    const s = l.uiScale;
    expect(l.arrangement).toBe('side');
    expect(s).toBe(1.14);
    const safeH = 820 - 44;
    expect(l.boardRect.h).toBeCloseTo(safeH - 32, 9);
    expect(l.boardRect.y).toBeCloseTo(24 + 16, 9);
    expectNoOverlaps(strips(l));
    const safe = { x: 0, y: 24, w: 1180, h: safeH };
    for (const r of strips(l)) expect(inside(r, safe)).toBe(true);
    const col = l.hudRect;
    for (const r of [l.trayRect, l.bottomBarRect]) {
      expect(r.x).toBeCloseTo(col.x, 9);
      expect(r.w).toBeCloseTo(col.w, 9);
    }
    expect(col.x).toBeGreaterThanOrEqual(l.boardRect.x + l.boardRect.w);
    expect(col.w).toBeGreaterThanOrEqual(360 * s - 1e-9);
    expect(col.w).toBeLessThanOrEqual(440 * s + 1e-9);
    expect(col.y).toBeCloseTo(l.boardRect.y, 9);
    expect(l.bottomBarRect.y + l.bottomBarRect.h).toBeCloseTo(l.boardRect.y + l.boardRect.h, 9);
    expect(l.trayRect.y + l.trayRect.h).toBeCloseTo(l.bottomBarRect.y, 9);
    // Board + gap + column are centered as a group.
    const left = l.boardRect.x;
    const right = col.x + col.w;
    expect(left).toBeCloseTo(1180 - right, 9);
    const stackScale = (820 - 44 - (64 + 84 + 96) * s) / 1200;
    expect(l.scale).toBeGreaterThanOrEqual(1.05 * stackScale);

    const lh = layout(vp, IPAD_INSETS, 'phone', 'left');
    expect(lh.arrangement).toBe('side');
    expect(lh.hudRect.x + lh.hudRect.w).toBeLessThanOrEqual(lh.boardRect.x);
    expect(lh.boardRect.w).toBeCloseTo(l.boardRect.w, 9);
    expect(lh.hudRect.w).toBeCloseTo(col.w, 9);
    expectNoOverlaps(strips(lh), 'left-handed');
  });

  it('LAY-08 (property) any window: everything inside the safe area, nothing overlaps', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 320, max: 1400 }),
        fc.integer({ min: 560, max: 1400 }),
        fc.integer({ min: 0, max: 60 }),
        fc.integer({ min: 0, max: 40 }),
        fc.boolean(),
        (w, h, top, bottom, leftHanded) => {
          const ins = { top, right: 0, bottom, left: 0 };
          const l = layout({ w, h }, ins, 'phone', leftHanded ? 'left' : 'right');
          const safe = { x: 0, y: top, w, h: h - top - bottom };
          const tag = `${w}×${h} ${top}/${bottom} ${leftHanded ? 'L' : 'R'}`;
          for (const r of strips(l)) expect(inside(r, safe), tag).toBe(true);
          expectNoOverlaps(strips(l), tag);
          expect(l.scale, tag).toBeGreaterThan(0);
          expect(l.boardRect.w / l.boardRect.h).toBeCloseTo(0.75, 9);
          if (l.arrangement === 'side') expect(w, tag).toBeGreaterThan(safe.h);
        },
      ),
    );
  });

  it('LAY-08 the 440×956 phone layout is unchanged', () => {
    const l = layout({ w: 440, h: 956 }, { top: 62, right: 0, bottom: 34, left: 0 }, 'phone');
    expect(l.arrangement).toBe('stack');
    expect(l.uiScale).toBe(1);
    expect(l.hudRect).toEqual({ x: 0, y: 62, w: 440, h: 64 });
    expect(l.trayRect).toEqual({ x: 0, y: 742, w: 440, h: 84 });
    expect(l.bottomBarRect).toEqual({ x: 0, y: 826, w: 440, h: 96 });
    expect(l.boardRect.x).toBeCloseTo(12, 9);
    expect(l.boardRect.w).toBeCloseTo(416, 9);
    expect(l.boardRect.y).toBeCloseTo(126 + (616 - 416 / 0.75) / 2, 9);
  });
});
