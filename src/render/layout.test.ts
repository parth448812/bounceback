import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cellAtScreen, layout, screenToWorld, worldToScreen, type Rect } from './layout';

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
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
    expect(l.boardRect.y + l.boardRect.h).toBeLessThanOrEqual(l.trayRect.y + 1e-9);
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
