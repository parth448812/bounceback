// Layout and coordinate mapping (Tech Spec §7.2): a pure function of viewport, safe area, form factor.
// The single source for the board rect; the DOM HUD reads it through CSS variables (ADR 0006).
import { BOARD_H, BOARD_W, CELL as CELL_UNITS, type Cellref, type Vec2 } from '../core/index';

export const WORLD_W = BOARD_W;
export const WORLD_H = BOARD_H;
export const CELL = CELL_UNITS;
export const PHONE_HUD_H = 64;
export const PHONE_TRAY_H = 84;
export const PHONE_BAR_H = 96;
export const PHONE_SIDE_MARGIN = 12;
/** Side column (GDD §10.4): margin around board and column, column width range at uiScale 1. */
export const SIDE_MARGIN = 16;
export const SIDE_COL_MIN = 360;
export const SIDE_COL_MAX = 440;
/** Width the stacked strips keep on scaled windows (the phone design width). */
export const STACK_COL_MIN = 440;
/** Gap between the board and the HUD / tray: on scaled windows (× uiScale), and at most on phones. */
export const STACK_GAP = 14;
const PHONE_GAP = 12;
/** Phones always keep this much above the tray, so its glowing card clears the board. */
const PHONE_MIN_GAP = 6;
/** The side column is used when its board is at least this much bigger than the stack's. */
const SIDE_PREFERENCE = 1.05;
const TV_OVERSCAN = 0.05;

export type Arrangement = 'stack' | 'side' | 'tv';
export type Handed = 'right' | 'left';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export interface Layout {
  formFactor: 'phone' | 'tv';
  /** stack = HUD, board, tray, bar top to bottom; side = one control column beside the board. */
  arrangement: Arrangement;
  /** Size multiplier for DOM controls and menus (GDD §10.4), in [1, 1.3]. */
  uiScale: number;
  viewport: { w: number; h: number };
  boardRect: Rect;
  /** Screen points per world unit. */
  scale: number;
  hudRect: Rect;
  trayRect: Rect;
  bottomBarRect: Rect;
}

/** GDD §10.4: bigger windows get bigger controls; phones and narrow windows stay at 1. */
export function uiScale(w: number, h: number): number {
  const s = Math.min(w / 600, h / 680, 1.3);
  return s <= 1 ? 1 : Math.round(s * 100) / 100;
}

export function layout(
  viewport: { w: number; h: number },
  safe: Insets,
  formFactor: 'phone' | 'tv',
  handed: Handed = 'right',
): Layout {
  if (formFactor === 'tv') return tvLayout(viewport);
  const stack = stackLayout(viewport, safe);
  const side = sideLayout(viewport, safe, stack.uiScale, handed);
  return side && side.scale >= SIDE_PREFERENCE * stack.scale ? side : stack;
}

function stackLayout(vp: { w: number; h: number }, safe: Insets): Layout {
  const left = safe.left;
  const width = Math.max(0, vp.w - safe.left - safe.right);
  const top = safe.top;
  const bottom = vp.h - safe.bottom;
  const s = uiScale(width, Math.max(0, bottom - top));
  const hudH = PHONE_HUD_H * s;
  const trayH = PHONE_TRAY_H * s;
  const barH = PHONE_BAR_H * s;
  const margin = PHONE_SIDE_MARGIN * s;
  const fullTop = top + hudH;
  const fullH = Math.max(0, bottom - barH - trayH - fullTop);
  // Breathing room (GDD §10.4): a fixed gap on scaled windows; phones only use spare height.
  const spare = Math.max(0, fullH - (WORLD_H * (width - 2 * margin)) / WORLD_W);
  const gapTop = s > 1 ? STACK_GAP * s : Math.min(PHONE_GAP, spare / 2);
  const gapBottom = s > 1 ? STACK_GAP * s : Math.max(PHONE_MIN_GAP, Math.min(PHONE_GAP, spare / 2));
  const regionTop = fullTop + gapTop;
  const regionH = Math.max(0, fullH - gapTop - gapBottom);
  const scale = Math.max(0, Math.min((width - 2 * margin) / WORLD_W, regionH / WORLD_H));
  const w = WORLD_W * scale;
  const h = WORLD_H * scale;
  const boardRect = { x: left + (width - w) / 2, y: regionTop + (regionH - h) / 2, w, h };
  // Phones keep full-width strips; scaled windows keep them in a column under the board.
  const colW = s > 1 ? Math.min(width, Math.max(w + 2 * margin, STACK_COL_MIN * s)) : width;
  const colX = left + (width - colW) / 2;
  const hudRect = { x: colX, y: top, w: colW, h: hudH };
  const bottomBarRect = { x: colX, y: bottom - barH, w: colW, h: barH };
  const trayRect = { x: colX, y: bottomBarRect.y - trayH, w: colW, h: trayH };
  return {
    formFactor: 'phone',
    arrangement: 'stack',
    uiScale: s,
    viewport: vp,
    boardRect,
    scale,
    hudRect,
    trayRect,
    bottomBarRect,
  };
}

/** Wide windows: a full-height board with the HUD, tray and bar in one column beside it. */
function sideLayout(
  vp: { w: number; h: number },
  safe: Insets,
  s: number,
  handed: Handed,
): Layout | null {
  const width = Math.max(0, vp.w - safe.left - safe.right);
  const height = Math.max(0, vp.h - safe.top - safe.bottom);
  if (width <= height) return null;
  const m = SIDE_MARGIN;
  const colMin = SIDE_COL_MIN * s;
  let scale = (height - 2 * m) / WORLD_H;
  if (width - WORLD_W * scale - 3 * m < colMin) scale = (width - 3 * m - colMin) / WORLD_W;
  const barH = PHONE_BAR_H * s;
  const trayH = PHONE_TRAY_H * s;
  const hudH = PHONE_HUD_H * s;
  const h = WORLD_H * scale;
  // The column needs room for its three strips beside the board.
  if (scale <= 0 || h < hudH + trayH + barH) return null;
  const w = WORLD_W * scale;
  const colW = Math.min(SIDE_COL_MAX * s, width - w - 3 * m);
  const groupW = w + m + colW;
  const x0 = safe.left + (width - groupW) / 2;
  const y = safe.top + (height - h) / 2;
  const boardX = handed === 'left' ? x0 + colW + m : x0;
  const colX = handed === 'left' ? x0 : x0 + w + m;
  const bottomBarRect = { x: colX, y: y + h - barH, w: colW, h: barH };
  return {
    formFactor: 'phone',
    arrangement: 'side',
    uiScale: s,
    viewport: vp,
    boardRect: { x: boardX, y, w, h },
    scale,
    hudRect: { x: colX, y, w: colW, h: hudH },
    trayRect: { x: colX, y: bottomBarRect.y - trayH, w: colW, h: trayH },
    bottomBarRect,
  };
}

/** M10 (Google TV) fills in the side panels; the board already fits the overscan-safe height. */
function tvLayout(vp: { w: number; h: number }): Layout {
  const mx = vp.w * TV_OVERSCAN;
  const my = vp.h * TV_OVERSCAN;
  const safeH = vp.h - 2 * my;
  const scale = safeH / WORLD_H;
  const w = WORLD_W * scale;
  const boardRect = { x: (vp.w - w) / 2, y: my, w, h: safeH };
  const panelW = boardRect.x - mx;
  return {
    formFactor: 'tv',
    arrangement: 'tv',
    uiScale: 1,
    viewport: vp,
    boardRect,
    scale,
    hudRect: { x: mx, y: my, w: panelW, h: safeH },
    trayRect: { x: boardRect.x + w, y: my, w: panelW, h: safeH / 2 },
    bottomBarRect: { x: boardRect.x + w, y: my + safeH / 2, w: panelW, h: safeH / 2 },
  };
}

export function worldToScreen(l: Layout, p: Vec2): Vec2 {
  return { x: l.boardRect.x + p.x * l.scale, y: l.boardRect.y + p.y * l.scale };
}

export function screenToWorld(l: Layout, p: Vec2): Vec2 {
  return { x: (p.x - l.boardRect.x) / l.scale, y: (p.y - l.boardRect.y) / l.scale };
}

/** The on-board cell under a screen point, or null outside the board. */
export function cellAtScreen(l: Layout, p: Vec2): Cellref | null {
  const w = screenToWorld(l, p);
  if (w.x < 0 || w.y < 0 || w.x >= WORLD_W || w.y >= WORLD_H) return null;
  return { row: Math.floor(w.y / CELL), col: Math.floor(w.x / CELL) };
}

export function inRect(r: Rect, p: Vec2): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}
