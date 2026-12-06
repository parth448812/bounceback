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
