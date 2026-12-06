// Presentation-only motion (GDD §11): recall glides, landing slides, row-advance slides and the
// marching aim guide. Pure and time-driven (callers pass `now` in ms), so it is unit-tested
// without Pixi. Never feeds back into the simulation.
import type { Vec2 } from '../core/index';

export const RECALL_MS = 420;
export const RECALL_STAGGER_MS = 120;
export const LAND_MS = 200;
export const SLIDE_MS = 240;
/** Guide dots march this many world units per second. */
export const GUIDE_SPEED = 60;
export const DOT_GAP = 26;
const ROW = 100;
const FADE_FROM = 0.8;

const clamp01 = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t);

export function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

export function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  if (c < 0.5) return 4 * c * c * c;
  const u = -2 * c + 2;
  return 1 - (u * u * u) / 2;
}

export interface Sprite {
  x: number;
  y: number;
  alpha: number;
}

interface Glide {
  from: Vec2;
  to: Vec2;
  start: number;
  ms: number;
  ease: (t: number) => number;
  fade: boolean;
}

export class Motion {
  private list: Glide[] = [];
  private slideStart = Number.NEGATIVE_INFINITY;

  constructor(public reduced = false) {}

  /** Every in-flight ball glides back to `to` (FX-02). */
  recall(from: readonly Vec2[], to: Vec2, now: number): void {
    if (this.reduced) return;
    const n = from.length;
    const step = n > 1 ? Math.min(RECALL_STAGGER_MS, 12 * (n - 1)) / (n - 1) : 0;
    for (let i = 0; i < n; i++) {
      const f = from[i];
      if (!f) continue;
      this.list.push({
        from: { x: f.x, y: f.y },
        to: { x: to.x, y: to.y },
        start: now + i * step,
        ms: RECALL_MS,
        ease: easeInOutCubic,
        fade: true,
      });
    }
  }

  /** A landed ball slides along the floor to the next launch point (FX-03). */
  land(fromX: number, toX: number, y: number, now: number): void {
    if (this.reduced) return;
    this.list.push({
      from: { x: fromX, y },
      to: { x: toX, y },
      start: now,
      ms: LAND_MS,
      ease: easeOutCubic,
      fade: false,
    });
  }

  /** Rows just advanced: start the slide-down (FX-04). */
  advance(now: number): void {
    if (!this.reduced) this.slideStart = now;
  }

  /** Writes the live glides into `out` (reusing its objects) and returns how many; drops finished ones. */
  glides(now: number, out: Sprite[]): number {
    let n = 0;
    let keep = 0;
    for (const g of this.list) {
      const t = (now - g.start) / g.ms;
      if (t >= 1) continue;
      this.list[keep++] = g;
      const k = g.ease(t);
      const s = out[n] ?? (out[n] = { x: 0, y: 0, alpha: 1 });
      s.x = g.from.x + (g.to.x - g.from.x) * k;
      s.y = g.from.y + (g.to.y - g.from.y) * k;
      s.alpha = g.fade && t > FADE_FROM ? 1 - (t - FADE_FROM) / (1 - FADE_FROM) : 1;
      n++;
    }
    this.list.length = keep;
    return n;
  }

  /** Vertical offset (world units) for everything on the board while rows slide down. */
  slideOffset(now: number): number {
    if (this.reduced) return 0;
    const t = (now - this.slideStart) / SLIDE_MS;
    if (t >= 1) return 0;
    return -ROW * (1 - easeOutCubic(t));
  }

  /** How far (0..DOT_GAP) the guide dots have marched. */
  guidePhase(now: number): number {
    if (this.reduced) return 0;
    return ((now * GUIDE_SPEED) / 1000) % DOT_GAP;
  }

  clear(): void {
    this.list.length = 0;
    this.slideStart = Number.NEGATIVE_INFINITY;
  }
}

export interface GuideDot {
  x: number;
  y: number;
  r: number;
  a: number;
}

export interface GuideShape {
  dots: GuideDot[];
  bounces: Vec2[];
  end: Vec2 | null;
}

const R_NEAR = 9;
const R_FAR = 4.5;
const A_NEAR = 0.95;
const A_FAR = 0.25;

/**
 * Dots along the preview path (FX-06). `portalJumps` holds indices i where the segment
 * points[i-1] → points[i] is a portal jump (not drawn, no length). `phase` shifts every dot forward.
 */
export function guideDots(
  points: readonly Vec2[],
  portalJumps: readonly number[],
  phase: number,
): GuideShape {
  const dots: GuideDot[] = [];
  const bounces: Vec2[] = [];
  const last = points[points.length - 1];
  if (!last) return { dots, bounces, end: null };
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    if (portalJumps.includes(i)) continue;
    const a = points[i - 1] as Vec2;
    const b = points[i] as Vec2;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  let walked = 0;
  let next = phase % DOT_GAP;
  for (let i = 1; i < points.length; i++) {
    if (portalJumps.includes(i)) continue;
    const a = points[i - 1] as Vec2;
    const b = points[i] as Vec2;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    for (; next <= walked + len && len > 0; next += DOT_GAP) {
      const k = (next - walked) / len;
      const f = total > 0 ? next / total : 0;
      dots.push({
        x: a.x + (b.x - a.x) * k,
        y: a.y + (b.y - a.y) * k,
        r: R_NEAR + (R_FAR - R_NEAR) * f,
        a: A_NEAR + (A_FAR - A_NEAR) * f,
      });
    }
    walked += len;
  }
  for (let i = 1; i + 1 < points.length; i++) {
    if (portalJumps.includes(i) || portalJumps.includes(i + 1)) continue;
    const p = points[i] as Vec2;
    bounces.push({ x: p.x, y: p.y });
  }
  return { dots, bounces, end: { x: last.x, y: last.y } };
}
