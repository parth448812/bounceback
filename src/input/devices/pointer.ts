// Pointer (touch/mouse) device → intents (Tech Spec §7.3). The only place raw pointer events are read.
import type { Cellref, Vec2 } from '../../core/index';
import { cellAtScreen, inRect, screenToWorld, type Layout } from '../../render/layout';
import {
  NUDGE_TAP_DEG,
  NUDGE_TAP_SLOP,
  nudgeGain,
  type InputMode,
  type IntentSink,
} from '../intents';

export interface PointerContext {
  layout(): Layout;
  mode(): InputMode;
  /** Ball spawn point in world units. */
  launchPoint(): Vec2;
  /** Screen point over the piece tray: its active card, elsewhere on the tray, or neither. */
  trayHit(p: Vec2): 'active' | 'tray' | null;
  /** The tentative piece occupying a cell, if any. */
  pieceAt(cell: Cellref): 'mirror' | 'other' | null;
  /** Which half of the fine-aim bar (GDD §10.1) the point is over, or null when off it. */
  aimBarHit?(p: Vec2): 'left' | 'right' | null;
  /** Monotonic ms (the platform clock); times the fire guard. */
  now?(): number;
}

/** After the game opens, board presses are ignored this long (GDD RULE-AIM-08, INP-14). */
export const FIRE_GUARD_MS = 300;

/** Movement (screen points) under which a press on a placed piece counts as a tap. */
export const TAP_SLOP = 10;

type Gesture =
  | { kind: 'aim' }
  | { kind: 'place' }
  /** x0/side: the press; x/t: the last emitted point; live once past the tap slop. */
  | { kind: 'nudge'; x0: number; side: 'left' | 'right'; x: number; t: number; live: boolean }
  | { kind: 'piece'; start: Vec2; mirror: boolean; dragging: boolean };

export class PointerDevice {
  private id: number | null = null;
  private g: Gesture | null = null;
  private guardUntil = -Infinity;
  /** Game frames still to draw before the fire guard can end (RULE-AIM-08). */
  private guardFrames = 0;

  constructor(
    private readonly ctx: PointerContext,
    private readonly emit: IntentSink,
  ) {}

  /** `t` is the event time in ms (only the fine-aim bar uses it, for its speed-scaled gain). */
  down(id: number, x: number, y: number, t = 0): void {
    if (this.id !== null) return; // INP-04: one pointer at a time
    const mode = this.ctx.mode();
    if (mode !== 'aim' && mode !== 'place') return;
    const p = { x, y };
    const l = this.ctx.layout();
    if (this.ctx.trayHit(p) === 'active') {
      this.start(id, { kind: 'place' });
      this.emit({ t: 'PlaceMode', on: true });
      this.emit({ t: 'CursorTo', cell: cellAtScreen(l, p) });
      return;
    }
    const side = mode === 'aim' ? (this.ctx.aimBarHit?.(p) ?? null) : null;
    if (side) {
      this.start(id, { kind: 'nudge', x0: x, side, x, t, live: false });
      return;
    }
    if (!inRect(l.boardRect, p)) return;
    // RULE-AIM-08: the second tap of a double tap on the button that opened the game. Judged by
    // the event's own time: a busy first frame can delay its handling past the guard.
    if (this.guardFrames > 0 || (t > 0 ? t : this.now()) < this.guardUntil) return;
    const cell = cellAtScreen(l, p);
    if (mode === 'place') {
      // Still choosing a cell (e.g. a portal's exit): touch and drag the cursor, release places.
      this.start(id, { kind: 'place' });
      this.emit({ t: 'CursorTo', cell });
      return;
    }
    const piece = cell ? this.ctx.pieceAt(cell) : null;
    if (piece) {
      this.start(id, { kind: 'piece', start: p, mirror: piece === 'mirror', dragging: false });
      return;
    }
    this.start(id, { kind: 'aim' });
    this.aimAt(p);
  }

  move(id: number, x: number, y: number, t = 0): void {
    if (id !== this.id || !this.g) return;
    const p = { x, y };
    const g = this.g;
    if (g.kind === 'aim') this.aimAt(p);
    else if (g.kind === 'nudge') this.nudge(g, x, t);
    else if (g.kind === 'place')
      this.emit({ t: 'CursorTo', cell: cellAtScreen(this.ctx.layout(), p) });
    else {
      if (!g.dragging && Math.hypot(p.x - g.start.x, p.y - g.start.y) > TAP_SLOP) {
        g.dragging = true;
        this.emit({ t: 'PlaceMode', on: true });
      }
      if (g.dragging) this.emit({ t: 'CursorTo', cell: cellAtScreen(this.ctx.layout(), p) });
    }
  }

  up(id: number, x: number, y: number, t = 0): void {
    if (id !== this.id || !this.g) return;
    const g = this.g;
    if (g.kind === 'nudge') this.nudge(g, x, t);
    this.end();
    const p = { x, y };
    if (g.kind === 'nudge') {
      // The bar never fires (the Fire button does). A tap turns one fine notch (INT-09).
      if (!g.live)
        this.emit({ t: 'AimNudge', deg: g.side === 'left' ? -NUDGE_TAP_DEG : NUDGE_TAP_DEG });
      return;
    }
    if (g.kind === 'aim') {
      this.aimAt(p);
      this.emit({ t: 'Fire' });
      return;
    }
    if (g.kind === 'piece' && !g.dragging) {
      if (g.mirror) this.emit({ t: 'Rotate' });
      return;
    }
    const cell = cellAtScreen(this.ctx.layout(), p);
    if (g.kind === 'piece' && this.ctx.trayHit(p) !== null) {
      this.emit({ t: 'PlaceMode', on: false });
      this.emit({ t: 'TakeBack' });
    } else if (cell) {
      this.emit({ t: 'CursorTo', cell });
      this.emit({ t: 'Place' });
    } else {
      this.emit({ t: 'PlaceMode', on: false });
    }
  }

  cancel(id: number): void {
    if (id !== this.id || !this.g) return;
    const g = this.g;
    this.end();
    if (g.kind === 'aim') this.emit({ t: 'AimCancel' });
    else if (g.kind === 'place' || (g.kind === 'piece' && g.dragging))
      this.emit({ t: 'PlaceMode', on: false });
  }

  /** Wire DOM pointer events on `el`. Returns a detach function. */
  attach(el: HTMLElement): () => void {
    const local = (e: PointerEvent): [number, number] => {
      const r = el.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // INP-08: overlays such as the first-time coach card keep their own presses.
      if (e.target instanceof Element && e.target.closest('[data-pointer-ignore]')) return;
      const [x, y] = local(e);
      this.down(e.pointerId, x, y, e.timeStamp);
      if (this.id === e.pointerId) {
        e.preventDefault();
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* synthetic events have no capture target */
        }
      }
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== this.id) return;
      e.preventDefault();
      const [x, y] = local(e);
      this.move(e.pointerId, x, y, e.timeStamp);
    };
    const onUp = (e: PointerEvent) => {
      const [x, y] = local(e);
      this.up(e.pointerId, x, y, e.timeStamp);
    };
    const onCancel = (e: PointerEvent) => {
      this.cancel(e.pointerId);
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onCancel);
    };
  }

  /** Ignore presses that start on the board for the next `ms` (the game screen just opened). */
  guardBoard(ms: number): void {
    this.guardUntil = this.now() + ms;
    // WebKit stamps a press queued behind a slow first frame with its late dispatch time, so the
    // guard also waits for the board to be drawn twice.
    this.guardFrames = 2;
  }

  /** Bootstrap calls this after each drawn game frame; it counts down the fire guard's frames. */
  frameShown(): void {
    if (this.guardFrames > 0) this.guardFrames--;
  }

  private now(): number {
    return this.ctx.now?.() ?? 0;
  }

  /** Drop any gesture in progress (screen change). */
  reset(): void {
    this.end();
  }

  private start(id: number, g: Gesture): void {
    this.id = id;
    this.g = g;
  }
  private end(): void {
    this.id = null;
    this.g = null;
  }
  /** Fine-aim drag (INT-08): arm after the slop, then turn by travel × speed-scaled gain. */
  private nudge(g: Extract<Gesture, { kind: 'nudge' }>, x: number, t: number): void {
    if (!g.live) {
      if (Math.abs(x - g.x0) < NUDGE_TAP_SLOP) return;
      g.live = true;
    }
    const dx = x - g.x;
    if (dx === 0) return;
    const dt = Math.min(100, Math.max(4, t - g.t));
    g.x = x;
    g.t = t;
    const deg = dx * nudgeGain(Math.abs(dx) / dt);
    this.emit({ t: 'AimNudge', deg: Math.round(deg * 1e6) / 1e6 });
  }
  private aimAt(p: Vec2): void {
    const w = screenToWorld(this.ctx.layout(), p);
    const o = this.ctx.launchPoint();
    this.emit({ t: 'AimSet', dir: { x: w.x - o.x, y: w.y - o.y } });
  }
}
