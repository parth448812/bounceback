// Home orbits (Tech Spec §7.3, INP-19): flick an orbit on Home's Core stage, or tap a ball on it.
// The only place their raw pointer events are read; the stage gets `orbitflick` / `orbittap`
// CustomEvents that Home turns into motion (UI-64, UI-65).

/** Orbit radii as fractions of the stage size: o1, o2, o3 (GDD §10.1, styles.css). */
export const ORBIT_RADII = [0.46, 0.36, 0.26] as const;
/** How far (fraction of the stage size) from an orbit's radius a press still grabs it. */
export const ORBIT_HIT = 0.055;
/** Travel (px) before a press becomes a flick drag; less is a tap. */
export const ORBIT_DRAG_SLOP = 8;
/** Slowest flick (turns/s) that counts. */
export const FLICK_MIN = 0.15;
/** A tap is released within this long (ms). */
export const TAP_MS = 300;
/** A tap reaches a ball whose centre is this close (px). */
export const BALL_HIT = 26;
/** The flick's speed is measured over this much of the end of the drag (ms). */
const FLICK_WINDOW_MS = 100;

export interface OrbitFlick {
  orbit: number;
  /** Turns per second, + = clockwise. */
  speed: number;
}
export interface OrbitTap {
  orbit: number;
  ball: number;
}

/** The orbit whose band holds a point `(dx, dy)` px from the stage centre, or null. */
export function orbitAt(dx: number, dy: number, size: number): number | null {
  if (size <= 0) return null;
  const r = Math.hypot(dx, dy) / size;
  let best: number | null = null;
  let bestDist = ORBIT_HIT;
  ORBIT_RADII.forEach((radius, i) => {
    const d = Math.abs(r - radius);
    if (d <= bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

/** Angle of a point around the centre in turns: 0 at the top, growing clockwise. */
const turnsOf = (dx: number, dy: number): number => Math.atan2(dx, -dy) / (2 * Math.PI);

interface Press {
  id: number;
  stage: HTMLElement;
  cx: number;
  cy: number;
  x0: number;
  y0: number;
  t0: number;
  orbit: number | null;
  dragging: boolean;
  /** Unwrapped angle (turns) and time of each move. */
  samples: { a: number; t: number }[];
}

const reducedMotion = (): boolean =>
  document.documentElement.classList.contains('reduce-motion') ||
  (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

/**
 * Wire flicks and taps on every `[data-orbits]` stage under `root`. `now` defaults to the
 * events' `timeStamp`. Returns a detach function.
 */
export function attachOrbitTouch(root: HTMLElement, opts: { now?: () => number } = {}): () => void {
  let press: Press | null = null;
  const when = (e: Event): number => (opts.now ? opts.now() : e.timeStamp);

  const onDown = (e: PointerEvent): void => {
    if (press || (e.pointerType === 'mouse' && e.button !== 0) || reducedMotion()) return;
    const target = e.target instanceof Element ? e.target : null;
    const stage = target?.closest('[data-orbits]');
    if (!(stage instanceof HTMLElement) || target?.closest('button, .floater')) return;
    const r = stage.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const t = when(e);
    press = {
      id: e.pointerId,
      stage,
      cx,
      cy,
      x0: e.clientX,
      y0: e.clientY,
      t0: t,
      orbit: orbitAt(e.clientX - cx, e.clientY - cy, r.width),
      dragging: false,
      samples: [{ a: turnsOf(e.clientX - cx, e.clientY - cy), t }],
    };
  };

  const onMove = (e: PointerEvent): void => {
    const p = press;
    if (!p || e.pointerId !== p.id) return;
    if (!p.dragging && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > ORBIT_DRAG_SLOP)
      p.dragging = true;
    const last = p.samples[p.samples.length - 1];
    let a = turnsOf(e.clientX - p.cx, e.clientY - p.cy);
    // Unwrap across the top so a drag through 0 keeps counting.
    if (last) a += Math.round(last.a - a);
    p.samples.push({ a, t: when(e) });
    if (p.samples.length > 32) p.samples.shift();
  };

  const emit = (stage: HTMLElement, type: string, detail: OrbitFlick | OrbitTap): void => {
    stage.dispatchEvent(new CustomEvent(type, { detail }));
  };

  const flickSpeed = (p: Press): number => {
    const last = p.samples[p.samples.length - 1];
    if (!last) return 0;
    let first = last;
    for (const s of p.samples) {
      if (s.t >= last.t - FLICK_WINDOW_MS) {
        first = s;
        break;
      }
    }
    // Never measure over less than one move: the sample just before the window if needed.
    if (first === last) first = p.samples[p.samples.length - 2] ?? last;
    const dt = (last.t - first.t) / 1000;
    return dt > 0 ? (last.a - first.a) / dt : 0;
  };

  const nearestBall = (p: Press, x: number, y: number): OrbitTap | null => {
    let best: OrbitTap | null = null;
    let bestDist = BALL_HIT;
    for (const b of p.stage.querySelectorAll<HTMLElement>('[data-orbit-ball]')) {
      const r = b.getBoundingClientRect();
      const d = Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y);
      const [orbit, ball] = (b.dataset['orbitBall'] ?? '').split('-').map(Number);
      if (d <= bestDist && Number.isInteger(orbit) && Number.isInteger(ball)) {
        bestDist = d;
        best = { orbit: orbit as number, ball: ball as number };
      }
    }
    return best;
  };

  const onUp = (e: PointerEvent): void => {
    const p = press;
    if (!p || e.pointerId !== p.id) return;
    press = null;
    if (p.dragging) {
      if (p.orbit === null) return;
      const speed = flickSpeed(p);
      if (Math.abs(speed) >= FLICK_MIN) emit(p.stage, 'orbitflick', { orbit: p.orbit, speed });
      return;
    }
    if (when(e) - p.t0 > TAP_MS) return;
    const hit = nearestBall(p, e.clientX, e.clientY);
    if (hit) emit(p.stage, 'orbittap', hit);
  };

  const onCancel = (e: PointerEvent): void => {
    if (press && e.pointerId === press.id) press = null;
  };

  root.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  return () => {
    root.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
  };
}
