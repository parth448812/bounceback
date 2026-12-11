// Home orbit motion (GDD §10.1, Tech Spec §7.5, UI-64): flick kicks, tap pops, the beat, and
// the trail dots of the "My ball" look. Each `.orbit` keeps its CSS spin; the `.orbit-kick`
// layer inside it carries the extra turns, so the base spin never leaves the compositor.
import { RAINBOW, type TrailDef } from '../content/cosmetics';
import type { TrailShape } from '../content/art';

/** Seconds per turn of o1, o2, o3 (styles.css `.orbit`). */
export const ORBIT_PERIODS = [9, 6, 4.2] as const;
/** Orbit radii as fractions of the stage (input/devices/orbitTouch.ts ORBIT_RADII). */
const RADII = [0.46, 0.36, 0.26] as const;
/** A flick's extra speed fades over about this long (s): the turns it adds = extra speed × tau. */
export const FLICK_TAU = 1;
/** Most turns one flick adds. */
export const KICK_MAX = 3;
/** A tapped ball nudges its orbit on by this much (turns). */
export const TAP_NUDGE = 0.06;
export const KICK_MS = 2200;
export const NUDGE_MS = 600;
/** Close to an exponential ease-back to the orbit's own speed. */
export const KICK_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
/** Nominal stage size (px) the trail spacing is laid out for. */
const STAGE_PX = 330;

/** The turns a flick of `speed` (turns/s, + clockwise) adds to an orbit, past its own speed. */
export function kickTurns(speed: number, orbit: number): number {
  const base = 1 / (ORBIT_PERIODS[orbit] ?? ORBIT_PERIODS[0]);
  const extra = speed - base;
  if (speed >= 0 && extra <= 0) return 0;
  const t = extra * FLICK_TAU;
  return Math.max(-KICK_MAX, Math.min(KICK_MAX, t));
}

const parseDeg = (v: string | null | undefined): number => {
  const m = /(-?[\d.]+)deg\s*$/.exec(v ?? '');
  return m ? Number(m[1]) : 0;
};
const deg = (v: number): string => `${Math.round(v * 100) / 100}deg`;

/** Turn a kick layer on by `turns` from wherever it is now, easing back over `ms`. */
export function kickOrbit(el: HTMLElement, turns: number, ms: number): void {
  const shown =
    typeof getComputedStyle === 'function' ? getComputedStyle(el).getPropertyValue('rotate') : '';
  const from = parseDeg(shown && shown !== 'none' ? shown : el.style.rotate);
  const to = from + turns * 360;
  const running = (el as { getAnimations?: () => readonly Animation[] }).getAnimations?.() ?? [];
  for (const a of running) a.cancel();
  el.style.rotate = deg(to);
  el.animate([{ rotate: deg(from) }, { rotate: deg(to) }], { duration: ms, easing: KICK_EASE });
}

/** A tapped or re-skinned ball pops (scale 1.7 → 1 with an overshoot) and sparks. */
export function popBall(el: HTMLElement, delayMs = 0): void {
  el.animate([{ scale: 1.7 }, { scale: 1 }], {
    duration: 450,
    delay: delayMs,
    easing: 'cubic-bezier(0.2, 1.6, 0.4, 1)',
    fill: 'backwards',
  });
  const spark = el.ownerDocument.createElement('i');
  spark.className = 'orbit-spark';
  if (delayMs > 0) spark.style.animationDelay = `${delayMs}ms`;
  el.append(spark);
  setTimeout(() => {
    spark.remove();
  }, 600 + delayMs);
}

/** Start the `beat-*` animations under `root` on the music's beat grid (UI-64). */
export function pinBeat(root: Element, origin: number): void {
  const get = (root as { getAnimations?: (o: { subtree: boolean }) => readonly Animation[] })
    .getAnimations;
  if (typeof get !== 'function') return;
  for (const a of get.call(root, { subtree: true })) {
    const name = (a as { animationName?: unknown }).animationName;
    if (typeof name === 'string' && name.startsWith('beat-')) a.startTime = origin;
  }
}

export interface TrailDot {
  /** Degrees from the ball, negative = behind a clockwise ball. */
  angle: number;
  /** Size as a fraction of the ball's. */
  scale: number;
  opacity: number;
  color: string;
  shape: TrailShape;
}

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

/** Up to 8 trail shapes behind a ball of `sizePx` on `orbit`, evenly spaced along the arc. */
export function trailDots(t: TrailDef, sizePx: number, orbit: number, ball: string): TrailDot[] {
  const n = Math.min(t.length, 8);
  const r = (RADII[orbit] ?? RADII[0]) * STAGE_PX;
  const step = ((0.45 * sizePx) / r) * (180 / Math.PI);
  const colorAt = (k: number): string => {
    const c = t.color;
    if (c === 'accent') return 'var(--accent)';
    if (c === 'ball') return ball;
    if (c === 'rainbow') return hex(RAINBOW[k % RAINBOW.length] ?? 0xffffff);
    if (typeof c === 'number') return hex(c);
    return hex(c[k % c.length] ?? 0xffffff);
  };
  const out: TrailDot[] = [];
  for (let k = 1; k <= n; k++) {
    const f = 1 - k / (n + 1);
    out.push({
      angle: -k * step,
      scale: (0.25 + 0.6 * f) * (t.size ?? 1),
      opacity: 0.85 * f,
      color: colorAt(k - 1),
      shape: t.shape ?? 'dot',
    });
  }
  return out;
}

let lastLook: string | null = null;

/** True when Home last showed a different ball look this session; remembers this one. */
export function lookChanged(key: string): boolean {
  const changed = lastLook !== null && lastLook !== key;
  lastLook = key;
  return changed;
}

/** Tests: forget the last look. */
export function resetOrbitLook(): void {
  lastLook = null;
}
