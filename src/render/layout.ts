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
const TV_OVERSCAN = 0.05;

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
  viewport: { w: number; h: number };
  boardRect: Rect;
  /** Screen points per world unit. */
  scale: number;
  hudRect: Rect;
  trayRect: Rect;
  bottomBarRect: Rect;
}

export function layout(
  viewport: { w: number; h: number },
  safe: Insets,
  formFactor: 'phone' | 'tv',
): Layout {
  return formFactor === 'tv' ? tvLayout(viewport) : phoneLayout(viewport, safe);
}

function phoneLayout(vp: { w: number; h: number }, safe: Insets): Layout {
  const left = safe.left;
  const width = Math.max(0, vp.w - safe.left - safe.right);
  const top = safe.top;
  const bottom = vp.h - safe.bottom;
  const hudRect = { x: left, y: top, w: width, h: PHONE_HUD_H };
  const bottomBarRect = { x: left, y: bottom - PHONE_BAR_H, w: width, h: PHONE_BAR_H };
  const trayRect = { x: left, y: bottomBarRect.y - PHONE_TRAY_H, w: width, h: PHONE_TRAY_H };
  const regionTop = top + PHONE_HUD_H;
  const regionH = Math.max(0, trayRect.y - regionTop);
  const scale = Math.max(0, Math.min((width - 2 * PHONE_SIDE_MARGIN) / WORLD_W, regionH / WORLD_H));
  const w = WORLD_W * scale;
  const h = WORLD_H * scale;
  const boardRect = { x: left + (width - w) / 2, y: regionTop + (regionH - h) / 2, w, h };
  return { formFactor: 'phone', viewport: vp, boardRect, scale, hudRect, trayRect, bottomBarRect };
}

/** M9 fills in the side panels; the board already fits the overscan-safe height. */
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
