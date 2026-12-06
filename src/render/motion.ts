// Presentation-only motion (GDD §11): recall glides, landing slides, row-advance slides and the
// marching aim guide. Pure and time-driven (callers pass `now` in ms), so it is unit-tested
// without Pixi. Never feeds back into the simulation.
import type { Vec2 } from '../core/index';

/** Danger pulse period (GDD §11: about once a second). */
export const DANGER_PERIOD_MS = 800;
const DANGER_MIN = 0.35;
/** A ball moving farther than this in one tick jumped (portal): don't interpolate it. */
const JUMP = 30;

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

/**
 * Danger strength in [0.35, 1]: 1 at the start of each 800 ms period, 0.35 halfway (DNG-02).
 * Reduced motion keeps it at full strength.
 */
export function dangerPulse(now: number, reduced: boolean): number {
  if (reduced) return 1;
  const phase = (now / DANGER_PERIOD_MS) * 2 * Math.PI;
  return DANGER_MIN + ((1 - DANGER_MIN) * (1 + Math.cos(phase))) / 2;
}

interface TrailBall {
  x: number;
  y: number;
  alive: boolean;
}

/**
 * Ball positions at the previous tick, so the renderer can draw balls between ticks (FX-07,
 * Tech Spec §7.1). `capture` runs just before each tick; it allocates only when the pool grows.
 */
export class BallTrail {
  private xs = new Float64Array(64);
  private ys = new Float64Array(64);
  private alive = new Uint8Array(64);
  private n = 0;

  capture(balls: readonly TrailBall[]): void {
    const n = balls.length;
    if (n > this.xs.length) {
      const cap = Math.max(n, this.xs.length * 2);
      this.xs = new Float64Array(cap);
      this.ys = new Float64Array(cap);
      this.alive = new Uint8Array(cap);
    }
    for (let i = 0; i < n; i++) {
      const b = balls[i];
      if (!b) continue;
      this.xs[i] = b.x;
      this.ys[i] = b.y;
      this.alive[i] = b.alive ? 1 : 0;
    }
    for (let i = n; i < this.n; i++) this.alive[i] = 0;
    this.n = n;
  }

  /** Where to draw ball `i` (currently at `b`) at `alpha` ∈ [0, 1] between the two ticks. */
  at(i: number, b: { x: number; y: number }, alpha: number, out: Vec2): Vec2 {
    if (i >= this.n || this.alive[i] !== 1) {
      out.x = b.x;
      out.y = b.y;
      return out;
    }
    const px = this.xs[i] ?? b.x;
    const py = this.ys[i] ?? b.y;
    const dx = b.x - px;
    const dy = b.y - py;
    if (dx * dx + dy * dy > JUMP * JUMP) {
      out.x = b.x;
      out.y = b.y;
      return out;
    }
    out.x = px + dx * alpha;
    out.y = py + dy * alpha;
    return out;
  }
}

// ---- ball trails (GDD §13, Tech Spec §7.5) ------------------------------------------------------

/** Units a ball must travel before its trail keeps a new position (frame-rate independent). */
export const TRAIL_SPACING = 14;
/** Most positions a trail keeps per ball. */
export const TRAIL_MAX = 10;
/** A move longer than this between frames (a portal) restarts the trail. */
export const TRAIL_JUMP = 300;

/** Per-ball-slot ring buffers of recent positions. Typed arrays; no allocation once sized. */
export class TrailBuffer {
  private xs: Float32Array;
  private ys: Float32Array;
  private heads: Uint8Array;
  private counts: Uint8Array;
  private slots: number;

  constructor(slots: number) {
    this.slots = Math.max(1, slots);
    this.xs = new Float32Array(this.slots * TRAIL_MAX);
    this.ys = new Float32Array(this.slots * TRAIL_MAX);
    this.heads = new Uint8Array(this.slots);
    this.counts = new Uint8Array(this.slots);
  }

  /** Make room for at least `slots` balls, keeping what is stored. */
  ensure(slots: number): void {
    if (slots <= this.slots) return;
    let n = this.slots;
    while (n < slots) n *= 2;
    const grow = <T extends Float32Array | Uint8Array>(
      a: T,
      size: number,
      make: (k: number) => T,
    ) => {
      const b = make(size);
      b.set(a);
      return b;
    };
    this.xs = grow(this.xs, n * TRAIL_MAX, (k) => new Float32Array(k));
    this.ys = grow(this.ys, n * TRAIL_MAX, (k) => new Float32Array(k));
    this.heads = grow(this.heads, n, (k) => new Uint8Array(k));
    this.counts = grow(this.counts, n, (k) => new Uint8Array(k));
    this.slots = n;
  }

  /**
   * Offer the ball's position. Positions are kept every TRAIL_SPACING units along the segment from
   * the newest kept one (filling in slow frames); a jump over TRAIL_JUMP restarts the trail.
   */
  push(slot: number, x: number, y: number, length: number): void {
    const cap = Math.min(TRAIL_MAX, Math.max(0, length));
    if (cap === 0 || slot >= this.slots) return;
    const base = slot * TRAIL_MAX;
    const n = this.counts[slot] ?? 0;
    const head = this.heads[slot] ?? 0;
    if (n === 0) {
      this.store(slot, head, x, y, 1);
      return;
    }
    const lx = this.xs[base + head] ?? 0;
    const ly = this.ys[base + head] ?? 0;
    const dx = x - lx;
    const dy = y - ly;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < TRAIL_SPACING) return;
    if (d > TRAIL_JUMP) {
      this.store(slot, head, x, y, 1);
      return;
    }
    const steps = Math.floor(d / TRAIL_SPACING);
    const ux = dx / d;
    const uy = dy / d;
    let h = head;
    let c = n;
    // Only the newest TRAIL_MAX can survive, so skip the older fill-ins.
    for (let j = Math.max(1, steps - TRAIL_MAX + 1); j <= steps; j++) {
      h = (h + 1) % TRAIL_MAX;
      c = Math.min(c + 1, cap);
      this.store(slot, h, lx + ux * TRAIL_SPACING * j, ly + uy * TRAIL_SPACING * j, c);
    }
  }

  private store(slot: number, head: number, x: number, y: number, count: number): void {
    const i = slot * TRAIL_MAX + head;
    this.xs[i] = x;
    this.ys[i] = y;
    this.heads[slot] = head;
    this.counts[slot] = count;
  }

  clear(slot: number): void {
    if (slot < this.slots) this.counts[slot] = 0;
  }

  count(slot: number): number {
    return slot < this.slots ? (this.counts[slot] ?? 0) : 0;
  }

  /** k = 0 is the newest kept position. */
  x(slot: number, k: number): number {
    return this.xs[this.index(slot, k)] ?? 0;
  }

  y(slot: number, k: number): number {
    return this.ys[this.index(slot, k)] ?? 0;
  }

  private index(slot: number, k: number): number {
    const head = this.heads[slot] ?? 0;
    return slot * TRAIL_MAX + ((head - k + TRAIL_MAX * 2) % TRAIL_MAX);
  }
}

/** Alpha and scale (of the ball) of trail dot k (1 = newest) in a trail of n dots. */
export function trailDot(k: number, n: number, out: { alpha: number; scale: number }): void {
  const f = k / (n + 1);
  out.alpha = 0.55 * (1 - f);
  out.scale = 1 - 0.55 * f;
}

/** Trail effects (GDD §13): the subset of a TrailDef the styling needs. */
export interface TrailFx {
  length: number;
  grow?: boolean;
  spin?: number;
  drift?: number;
  zigzag?: number;
  flicker?: boolean;
  size?: number;
}

export interface TrailDotStyle {
  alpha: number;
  scale: number;
  rotation: number;
  /** Sideways offset (world units, perpendicular to the path). */
  side: number;
  /** Palette index. */
  color: number;
}

const DRIFT = [0.6, -0.9, 0.3, 1, -0.5, -0.2, 0.8, -1, 0.1, -0.7] as const;

/** 0…1 from an integer (a cheap deterministic hash; render only). */
function hash01(i: number): number {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Style of trail dot k (1 = newest) of n at time `now` (ms). */
export function trailStyle(
  fx: TrailFx,
  k: number,
  n: number,
  now: number,
  reduced: boolean,
  out: TrailDotStyle,
): void {
  const f = k / (n + 1);
  out.alpha = 0.55 * (1 - f);
  out.scale = (fx.grow ? 0.45 + 0.8 * f : 1 - 0.55 * f) * (fx.size ?? 1);
  const spin = fx.spin ?? 0;
  out.rotation = spin > 0 ? k * 0.7 + (reduced ? 0 : (now / 1000) * spin * Math.PI * 2) : 0;
  if (fx.zigzag) out.side = k % 2 === 1 ? fx.zigzag : -fx.zigzag;
  else if (fx.drift) out.side = fx.drift * (DRIFT[k % DRIFT.length] ?? 0);
  else out.side = 0;
  if (fx.flicker && !reduced) out.alpha *= 0.45 + 0.55 * hash01(Math.floor(now / 60) + k * 13);
  out.color = k - 1;
}
