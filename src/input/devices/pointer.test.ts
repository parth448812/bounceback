import { describe, expect, it } from 'vitest';
import { layout, worldToScreen } from '../../render/layout';
import type { Cellref } from '../../core/index';
import type { InputMode, Intent } from '../intents';
import { FIRE_GUARD_MS, PointerDevice, type PointerContext } from './pointer';

const L = layout({ w: 440, h: 956 }, { top: 62, right: 0, bottom: 34, left: 0 }, 'phone');
const ACTIVE_CARD = { x: L.trayRect.x + 8, y: L.trayRect.y + 8, w: 68, h: 68 };

function setup(
  o: { mode?: InputMode; pieces?: Record<string, 'mirror' | 'other'>; now?: () => number } = {},
) {
  const out: Intent[] = [];
  const ctx: PointerContext = {
    layout: () => L,
    now: o.now ?? (() => 0),
    mode: () => o.mode ?? 'aim',
    launchPoint: () => ({ x: 350, y: 988 }),
    trayHit: (p) =>
      p.x >= ACTIVE_CARD.x &&
      p.x <= ACTIVE_CARD.x + ACTIVE_CARD.w &&
      p.y >= ACTIVE_CARD.y &&
      p.y <= ACTIVE_CARD.y + ACTIVE_CARD.h
        ? 'active'
        : p.y >= L.trayRect.y && p.y <= L.trayRect.y + L.trayRect.h
          ? 'tray'
          : null,
    pieceAt: (c: Cellref) => o.pieces?.[`${c.row},${c.col}`] ?? null,
    aimBarHit: (p) =>
      p.y >= L.bottomBarRect.y && p.x > 100 && p.x < 340 ? (p.x < 220 ? 'left' : 'right') : null,
  };
  const dev = new PointerDevice(ctx, (i) => out.push(i));
  return { dev, out };
}
const at = (x: number, y: number) => worldToScreen(L, { x, y });
const card = { x: ACTIVE_CARD.x + 30, y: ACTIVE_CARD.y + 30 };

describe('pointer device (Tech Spec §7.3)', () => {
  it('INT-08 dragging the aim bar → AimNudge scaled by drag speed (slow = fine, fast = coarse); releasing never fires', () => {
    const { dev, out } = setup();
    const y = L.bottomBarRect.y + 40;
    const nudges = () => out.map((i) => (i.t === 'AimNudge' ? i.deg : NaN));
    // Slow drag: 0.05 pt/ms → 0.15°/pt. The first 4 pt only arm the drag, then the whole travel counts.
    dev.down(1, 200, y, 0);
    dev.move(1, 202, y, 40);
    expect(out).toEqual([]);
    dev.move(1, 205, y + 15, 100); // 5 pt from the press, 3 pt in 60 ms
    dev.move(1, 207, y, 140); // 2 pt in 40 ms
    dev.up(1, 207, y, 150);
    expect(nudges().map((d) => +d.toFixed(6))).toEqual([0.75, 0.3]);
    // Fast swipe: 20 pt in 10 ms (2 pt/ms) → 1.2°/pt; leftwards is negative.
    out.length = 0;
    dev.down(1, 300, y, 1000);
    dev.move(1, 280, y, 1010);
    dev.up(1, 280, y, 1020);
    expect(nudges().map((d) => +d.toFixed(6))).toEqual([-24]);
    // In between: 0.55 pt/ms → halfway gain 0.675°/pt.
    out.length = 0;
    dev.down(1, 150, y, 2000);
    dev.move(1, 161, y, 2020);
    expect(nudges().map((d) => +d.toFixed(6))).toEqual([7.425]);
    dev.up(1, 161, y, 2030);
    expect(out.some((i) => i.t === 'Fire')).toBe(false);
    // Not while balls fly.
    const busy = setup({ mode: 'resolving' });
    busy.dev.down(1, 200, y, 0);
    busy.dev.move(1, 260, y, 100);
    busy.dev.up(1, 260, y, 120);
    expect(busy.out).toEqual([]);
  });

  it('INT-09 a tap on the aim bar turns the aim 0.1° toward the half tapped', () => {
    const { dev, out } = setup();
    const y = L.bottomBarRect.y + 40;
    dev.down(1, 150, y, 0);
    dev.move(1, 152, y, 30); // jitter under the 4 pt slop
    dev.up(1, 152, y, 60);
    dev.down(1, 300, y, 100);
    dev.up(1, 300, y, 160);
    expect(out).toEqual([
      { t: 'AimNudge', deg: -0.1 },
      { t: 'AimNudge', deg: 0.1 },
    ]);
  });

  it('INT-01 drag on the board → AimSet(finger − launch point) in world units', () => {
    const { dev, out } = setup();
    const a = at(350, 500);
    dev.down(1, a.x, a.y);
    const b = at(500, 400);
    dev.move(1, b.x, b.y);
    const sets = out.filter((i) => i.t === 'AimSet');
    expect(sets).toHaveLength(2);
    const last = sets[1];
    if (last?.t !== 'AimSet') throw new Error('no AimSet');
    expect(last.dir.x).toBeCloseTo(150, 6);
    expect(last.dir.y).toBeCloseTo(-588, 6);
    dev.up(1, b.x, b.y);
    expect(out.at(-1)).toEqual({ t: 'Fire' });
  });

  it('INP-14 board presses that start within the fire guard after entering the game do nothing', () => {
    let now = 1000;
    const { dev, out } = setup({ now: () => now });
    dev.guardBoard(FIRE_GUARD_MS); // the screen just became GAME (bootstrap)
    expect(FIRE_GUARD_MS).toBe(300);
    const a = at(350, 500);
    now = 1120; // the second tap of a double tap on Play again
    dev.down(1, a.x, a.y);
    now = 1400; // released after the guard: still the same ignored press
    dev.move(1, a.x + 5, a.y);
    dev.up(1, a.x, a.y);
    expect(out).toEqual([]);
    // The tray and the aim bar stay live during the guard.
    now = 1100;
    dev.guardBoard(FIRE_GUARD_MS);
    dev.down(2, card.x, card.y);
    expect(out[0]).toEqual({ t: 'PlaceMode', on: true });
    dev.cancel(2);
    out.length = 0;
    // A tap made during the guard but handled late (a busy first frame) is still ignored: the
    // event's own time counts.
    now = 2000;
    dev.guardBoard(FIRE_GUARD_MS);
    now = 2600;
    dev.down(4, a.x, a.y, 2100);
    dev.up(4, a.x, a.y, 2600);
    expect(out).toEqual([]);
    // Once the guard is over, a press aims and fires as usual (reset doesn't restart it).
    now = 2700;
    dev.frameShown();
    dev.frameShown();
    dev.reset();
    dev.down(3, a.x, a.y);
    dev.up(3, a.x, a.y);
    expect(out.at(-1)).toEqual({ t: 'Fire' });
  });

  it('INP-14 the fire guard holds until the game has drawn two frames, whatever the clock says', () => {
    let now = 1000;
    const { dev, out } = setup({ now: () => now });
    dev.guardBoard(FIRE_GUARD_MS);
    const a = at(350, 500);
    // WebKit stamps a press queued behind a slow first game frame with its late dispatch time.
    now = 1500;
    dev.down(1, a.x, a.y, 1500);
    dev.up(1, a.x, a.y, 1520);
    expect(out).toEqual([]);
    dev.frameShown();
    dev.down(2, a.x, a.y, 1550);
    dev.up(2, a.x, a.y, 1560);
    expect(out).toEqual([]);
    dev.frameShown();
    dev.down(3, a.x, a.y, 1600);
    dev.up(3, a.x, a.y, 1610);
    expect(out.at(-1)).toEqual({ t: 'Fire' });
    // A new guard needs two new frames.
    out.length = 0;
    now = 3000;
    dev.guardBoard(FIRE_GUARD_MS);
    dev.frameShown();
    dev.down(4, a.x, a.y, 3400);
    dev.up(4, a.x, a.y, 3410);
    expect(out).toEqual([]);
  });

  it('INT-01 a touch outside the board and tray does nothing', () => {
    const { dev, out } = setup();
    dev.down(1, 5, 70); // HUD
    dev.move(1, 50, 80);
    dev.up(1, 50, 80);
    expect(out).toEqual([]);
  });

  it('INT-02 drag from the tray active piece → PlaceMode(on) + CursorTo(hovered cell); drop → Place', () => {
    const { dev, out } = setup();
    dev.down(1, card.x, card.y);
    expect(out).toEqual([
      { t: 'PlaceMode', on: true },
      { t: 'CursorTo', cell: null },
    ]);
    const p = at(250, 350);
    dev.move(1, p.x, p.y);
    expect(out.at(-1)).toEqual({ t: 'CursorTo', cell: { row: 3, col: 2 } });
    dev.up(1, p.x, p.y);
    expect(out.at(-1)).toEqual({ t: 'Place' });
    expect(out.some((i) => i.t === 'AimSet' || i.t === 'Fire')).toBe(false);
  });

  it('INT-02 dropping outside the board cancels: no Place', () => {
    const { dev, out } = setup();
    dev.down(1, card.x, card.y);
    const p = at(250, 350);
    dev.move(1, p.x, p.y);
    dev.move(1, 10, 70);
    dev.up(1, 10, 70);
    expect(out.some((i) => i.t === 'Place')).toBe(false);
    expect(out.at(-1)).toEqual({ t: 'PlaceMode', on: false });
  });

  it('INT-03 tap on a placed mirror → Rotate; tap on a bumper → nothing', () => {
    const { dev, out } = setup({ pieces: { '4,3': 'mirror', '5,1': 'other' } });
    const m = at(350, 450);
    dev.down(1, m.x, m.y);
    dev.move(1, m.x + 2, m.y + 1);
    dev.up(1, m.x + 2, m.y + 1);
    expect(out).toEqual([{ t: 'Rotate' }]);
    out.length = 0;
    const b = at(150, 550);
    dev.down(2, b.x, b.y);
    dev.up(2, b.x, b.y);
    expect(out).toEqual([]);
  });

  it('INT-03 drag a placed piece onto the tray → TakeBack; onto another cell → Place', () => {
    const { dev, out } = setup({ pieces: { '4,3': 'mirror' } });
    const m = at(350, 450);
    dev.down(1, m.x, m.y);
    const q = at(450, 650);
    dev.move(1, q.x, q.y);
    expect(out).toEqual([
      { t: 'PlaceMode', on: true },
      { t: 'CursorTo', cell: { row: 6, col: 4 } },
    ]);
    dev.move(1, card.x + 100, card.y);
    dev.up(1, card.x + 100, card.y);
    expect(out.at(-1)).toEqual({ t: 'TakeBack' });

    out.length = 0;
    dev.down(2, m.x, m.y);
    dev.move(2, q.x, q.y);
    dev.up(2, q.x, q.y);
    expect(out.at(-1)).toEqual({ t: 'Place' });
  });

  it('INP-04 pointercancel → idle, no fire; a second simultaneous pointer is ignored', () => {
    const { dev, out } = setup();
    const a = at(350, 500);
    dev.down(1, a.x, a.y);
    const b = at(100, 100);
    dev.down(2, b.x, b.y);
    dev.move(2, b.x + 5, b.y);
    dev.up(2, b.x + 5, b.y);
    expect(out).toHaveLength(1);
    dev.cancel(1);
    expect(out.at(-1)).toEqual({ t: 'AimCancel' });
    dev.up(1, a.x, a.y);
    expect(out.some((i) => i.t === 'Fire')).toBe(false);
  });

  it('INP-05 pointer is inert while resolving or in menus', () => {
    for (const mode of ['resolving', 'menu'] as const) {
      const { dev, out } = setup({ mode });
      const a = at(350, 500);
      dev.down(1, a.x, a.y);
      dev.up(1, a.x, a.y);
      dev.down(2, card.x, card.y);
      dev.up(2, card.x, card.y);
      expect(out).toEqual([]);
    }
  });

  it('INT-02 in place mode a touch on the board moves the cursor and its release places (portal exit)', () => {
    const { dev, out } = setup({ mode: 'place' });
    const a = at(650, 250);
    dev.down(1, a.x, a.y);
    expect(out).toEqual([{ t: 'CursorTo', cell: { row: 2, col: 6 } }]);
    const b = at(750, 250);
    dev.move(1, b.x, b.y);
    dev.up(1, b.x, b.y);
    expect(out.slice(1)).toEqual([
      { t: 'CursorTo', cell: { row: 2, col: 7 } },
      { t: 'CursorTo', cell: { row: 2, col: 7 } },
      { t: 'Place' },
    ]);
    expect(out.some((i) => i.t === 'AimSet' || i.t === 'Fire')).toBe(false);
  });
});
