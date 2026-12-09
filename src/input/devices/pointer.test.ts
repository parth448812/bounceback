import { describe, expect, it } from 'vitest';
import { layout, worldToScreen } from '../../render/layout';
import type { Cellref } from '../../core/index';
import type { InputMode, Intent } from '../intents';
import { PointerDevice, type PointerContext } from './pointer';

const L = layout({ w: 440, h: 956 }, { top: 62, right: 0, bottom: 34, left: 0 }, 'phone');
const ACTIVE_CARD = { x: L.trayRect.x + 8, y: L.trayRect.y + 8, w: 68, h: 68 };

function setup(o: { mode?: InputMode; pieces?: Record<string, 'mirror' | 'other'> } = {}) {
  const out: Intent[] = [];
  const ctx: PointerContext = {
    layout: () => L,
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
    aimBarHit: (p) => p.y >= L.bottomBarRect.y && p.x > 100 && p.x < 340,
  };
  const dev = new PointerDevice(ctx, (i) => out.push(i));
  return { dev, out };
}
const at = (x: number, y: number) => worldToScreen(L, { x, y });
const card = { x: ACTIVE_CARD.x + 30, y: ACTIVE_CARD.y + 30 };

describe('pointer device (Tech Spec §7.3)', () => {
  it('INT-08 dragging the aim bar → AimNudge of 0.1° per point moved; releasing never fires', () => {
    const { dev, out } = setup();
    const y = L.bottomBarRect.y + 40;
    dev.down(1, 200, y);
    dev.move(1, 230, y + 15);
    dev.move(1, 220, y);
    dev.up(1, 220, y);
    expect(out).toEqual([
      { t: 'AimNudge', deg: 3 },
      { t: 'AimNudge', deg: -1 },
    ]);
    // Not while balls fly.
    const busy = setup({ mode: 'resolving' });
    busy.dev.down(1, 200, y);
    busy.dev.move(1, 260, y);
    expect(busy.out).toEqual([]);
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
