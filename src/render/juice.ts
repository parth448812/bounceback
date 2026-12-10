// Juice helpers (GDD §11, Tech Spec §7.5): sparks, screen shake, floating "+1"s, pickup breathing
// and block hit pulses. Pure and time-driven (callers pass `now` in ms); no Pixi here.

export const SPARK_CAP = 256;
export const SHAKE_MS = 220;
export const SHAKE_MAX = 18;
export const FLOAT_MS = 600;
export const FLOAT_CAP = 8;
const FLOAT_RISE = 60;
const GOLDEN = 2.399963229728653;
const TAU = 2 * Math.PI;

/** Pooled particles: fixed arrays, the oldest slot is reused past SPARK_CAP. */
export class Sparks {
  private readonly x0 = new Float64Array(SPARK_CAP);
  private readonly y0 = new Float64Array(SPARK_CAP);
  private readonly dx = new Float64Array(SPARK_CAP);
  private readonly dy = new Float64Array(SPARK_CAP);
  private readonly start = new Float64Array(SPARK_CAP);
  private readonly life = new Float64Array(SPARK_CAP);
  private readonly color = new Uint32Array(SPARK_CAP);
  private readonly size = new Float64Array(SPARK_CAP);
  private next = 0;
  private bursts = 0;

  /** `n` sparks from (x, y): evenly spread directions, up to `speed` units/s, for `lifeMs`. */
  burst(
    x: number,
    y: number,
    n: number,
    speed: number,
    lifeMs: number,
    color: number,
    size: number,
    now: number,
  ): void {
    const turn = (this.bursts++ * GOLDEN) % TAU;
    for (let i = 0; i < n; i++) {
      const k = this.next;
      this.next = (k + 1) % SPARK_CAP;
      const ang = turn + (TAU * i) / n;
      // Deterministic speed variety so a burst doesn't look like a perfect circle.
      const reach = ((speed * lifeMs) / 1000) * (0.55 + 0.45 * (((i * 7) % 5) / 4));
      this.x0[k] = x;
      this.y0[k] = y;
      this.dx[k] = Math.cos(ang) * reach;
      this.dy[k] = Math.sin(ang) * reach;
      this.start[k] = now;
      this.life[k] = lifeMs;
      this.color[k] = color;
      this.size[k] = size;
    }
  }

  /** Visit every live spark; returns how many. */
  each(
    now: number,
    fn: (x: number, y: number, alpha: number, size: number, color: number) => void,
  ): number {
    let n = 0;
    for (let k = 0; k < SPARK_CAP; k++) {
      const life = this.life[k] ?? 0;
      if (life <= 0) continue;
      const t = (now - (this.start[k] ?? 0)) / life;
      if (t >= 1) {
        this.life[k] = 0;
        continue;
      }
      if (t < 0) continue;
      const u = 1 - t;
      const e = 1 - u * u; // ease-out travel
      fn(
        (this.x0[k] ?? 0) + (this.dx[k] ?? 0) * e,
        (this.y0[k] ?? 0) + (this.dy[k] ?? 0) * e,
        u,
        (this.size[k] ?? 0) * (0.5 + 0.5 * u),
        this.color[k] ?? 0,
      );
      n++;
    }
    return n;
  }
}

/** Decaying board shake. Offsets stay within the summed (capped) kick size. */
export class Shake {
  reduced = false;
  private readonly amt = new Float64Array(8);
  private readonly at = new Float64Array(8);
  private next = 0;

  kick(amount: number, now: number): void {
    if (this.reduced) return;
    this.amt[this.next] = amount;
    this.at[this.next] = now;
    this.next = (this.next + 1) % 8;
  }

  offset(now: number, out: { x: number; y: number }): { x: number; y: number } {
    let a = 0;
    if (!this.reduced)
      for (let i = 0; i < 8; i++) {
        const t = (now - (this.at[i] ?? 0)) / SHAKE_MS;
        if ((this.amt[i] ?? 0) <= 0 || t < 0 || t >= 1) continue;
        a += (this.amt[i] ?? 0) * (1 - t) * (1 - t);
      }
    if (a > SHAKE_MAX) a = SHAKE_MAX;
    if (a === 0) {
      out.x = 0;
      out.y = 0;
      return out;
    }
    const th = now * 0.09;
    out.x = a * Math.sin(th);
    out.y = a * Math.cos(th);
    return out;
  }
}

interface Float {
  x: number;
  y: number;
  text: string;
  color: number;
  start: number;
}

/** Floating "+1" labels: rise 60 units and fade over 600 ms. */
export class FloatTexts {
  private readonly list: Float[] = [];
  private next = 0;

  spawn(x: number, y: number, text: string, color: number, now: number): void {
    const f = { x, y, text, color, start: now };
    if (this.list.length < FLOAT_CAP) this.list.push(f);
    else {
      this.list[this.next] = f;
      this.next = (this.next + 1) % FLOAT_CAP;
    }
  }

  each(
    now: number,
    fn: (x: number, y: number, alpha: number, text: string, color: number, i: number) => void,
  ): number {
    let n = 0;
    for (let i = 0; i < this.list.length; i++) {
      const f = this.list[i];
      if (!f) continue;
      const t = (now - f.start) / FLOAT_MS;
      if (t < 0 || t >= 1) continue;
      const u = 1 - t;
      fn(f.x, f.y - FLOAT_RISE * (1 - u * u), u, f.text, f.color, i);
      n++;
    }
    return n;
  }
}

/** Pickup idle scale in [0.92, 1.08], ~1.4 s period, phase offset by id. */
export function breathe(now: number, id: number, reduced: boolean): number {
  if (reduced) return 1;
  return 1 + 0.08 * Math.sin((TAU * now) / 1400 + id * 1.7);
}

/** Block hit pulse: 1 → 1.06 at 40 ms → 1 at 80 ms. */
export function hitPulse(now: number, start: number, reduced: boolean): number {
  if (reduced) return 1;
  const t = (now - start) / 80;
  if (t < 0 || t >= 1) return 1;
  return 1 + 0.06 * Math.sin(Math.PI * t);
}

export const SQUASH_MS = 60;

/** Bumper squash (GDD §11): wide and short at the middle of a 60 ms hit, 1×1 outside it. */
export function squash(
  now: number,
  start: number,
  reduced: boolean,
  out: { sx: number; sy: number },
): void {
  const t = (now - start) / SQUASH_MS;
  if (reduced || t < 0 || t >= 1) {
    out.sx = 1;
    out.sy = 1;
    return;
  }
  const k = 0.15 * Math.sin(Math.PI * t);
  out.sx = 1 + k;
  out.sy = 1 - k;
}

export const IMPLODE_MS = 500;
export const DESAT_MS = 400;

/**
 * Core sunk (GDD §11): the Core shrinks to nothing (ease-in) while a ring flash grows out of it;
 * `ring` is 0..1 of its reach, `alpha` fades both. Reduced motion: already gone (the flash stays).
 */
export function implode(
  now: number,
  start: number,
  reduced: boolean,
  out: { core: number; ring: number; alpha: number },
): void {
  const t = reduced ? 1 : Math.min(1, Math.max(0, (now - start) / IMPLODE_MS));
  const c = Math.min(1, t * 1.6);
  out.core = 1 - c * c;
  out.ring = 1 - (1 - t) * (1 - t);
  out.alpha = 1 - t;
}

/** Lose (GDD §11): board desaturation 0 → 1 over 400 ms, eased out; Reduced motion → at once. */
export function desaturation(now: number, start: number, reduced: boolean): number {
  if (now < start) return 0;
  if (reduced) return 1;
  const t = Math.min(1, (now - start) / DESAT_MS);
  return 1 - (1 - t) * (1 - t);
}

/**
 * The board's grey-out (FX-17): the loss desaturation only while the run is still LOST. A Continue
 * (RULE-END-06) moves the run on to another phase, which brings the colour straight back.
 */
export function lossGrey(now: number, lostAt: number, phase: string, reduced: boolean): number {
  return lostAt < 0 || phase !== 'LOST' ? 0 : desaturation(now, lostAt, reduced);
}

export const PERF_WINDOW_MS = 3000;
export const PERF_FRAME_MS = 20;
/** Frames longer than this are pauses (backgrounded tab, debugger), not slowness. */
const PERF_GAP_MS = 250;

/**
 * Performance mode (Tech Spec §7.5): on for TV, and on (for the session) once the average frame
 * over a 3 s window of play exceeds 20 ms.
 */
export class PerfMonitor {
  on: boolean;
  private last = -1;
  private sum = 0;
  private n = 0;

  constructor(forced: boolean) {
    this.on = forced;
  }

  /** Call once per rendered frame with the frame time; returns `on`. */
  frame(now: number): boolean {
    if (this.on) return true;
    const dt = this.last < 0 ? -1 : now - this.last;
    this.last = now;
    if (dt <= 0 || dt > PERF_GAP_MS) return false;
    this.sum += dt;
    this.n++;
    if (this.sum >= PERF_WINDOW_MS) {
      if (this.sum / this.n > PERF_FRAME_MS) this.on = true;
      this.sum = 0;
      this.n = 0;
    }
    return this.on;
  }

  /** The loop stopped (menus): the next frame starts a fresh measurement. */
  pause(): void {
    this.last = -1;
  }
}

/** Sparks per burst: ×0.3 in performance mode, at least 1. */
export function sparkCount(n: number, perf: boolean): number {
  return perf ? Math.max(1, Math.round(n * 0.3)) : n;
}
