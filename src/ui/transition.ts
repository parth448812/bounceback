/**
 * Screen transitions (GDD §10.1, Tech Spec §7.5, UI-15, UI-19).
 *
 * No View Transitions API: snapshotting the whole page, WebGL canvas included, froze frames for
 * hundreds of ms per change. Instead the outgoing UI is cloned into a fade layer above the live UI
 * and faded out there, while the new screen renders underneath at once.
 */

/** How long the outgoing screen takes to fade (matches `.ui-fade.fading` in styles.css). */
export const FADE_MS = 200;

export interface CrossfadeOpts {
  reducedMotion: boolean;
  from: string;
  to: string;
  /** `--phase` for the clone, so its loops keep going where the live screen was. */
  phase: string;
  ms?: number;
}

let cancelCurrent: (() => void) | null = null;

/** Clone `uiRoot`'s children into `layer` and fade them out. Call before the new screen renders. */
export function crossfade(uiRoot: HTMLElement, layer: HTMLElement, o: CrossfadeOpts): void {
  cancelCurrent?.();
  cancelCurrent = null;
  if (o.reducedMotion || (o.from === 'GAME' && o.to === 'PAUSED')) return;
  const html = layer.ownerDocument.documentElement;
  for (const child of Array.from(uiRoot.children)) {
    const clone = child.cloneNode(true) as HTMLElement;
    for (const el of [clone, ...Array.from(clone.querySelectorAll('*'))]) {
      el.removeAttribute('data-testid');
      el.removeAttribute('data-screen');
      el.removeAttribute('id');
    }
    clone.classList.remove('intro'); // never replay an entrance on the way out
    clone.setAttribute('inert', '');
    clone.setAttribute('aria-hidden', 'true');
    clone.style.setProperty('--phase', o.phase);
    layer.append(clone);
    // Clones start scrolled to the top; keep the outgoing scroll position (the level map).
    const src = child.querySelectorAll('[data-keep-scroll]');
    const dst = clone.querySelectorAll('[data-keep-scroll]');
    src.forEach((el, i) => {
      const d = dst[i];
      if (d) d.scrollTop = el.scrollTop;
    });
  }
  if (layer.childElementCount === 0) return;
  html.dataset['transitioning'] = '1';
  layer.classList.remove('fading');
  layer.getBoundingClientRect(); // reflow so the fade animation restarts
  layer.classList.add('fading');
  const done = () => {
    clearTimeout(timer);
    layer.replaceChildren();
    layer.classList.remove('fading');
    delete html.dataset['transitioning'];
    if (cancelCurrent === done) cancelCurrent = null;
  };
  const timer = setTimeout(done, o.ms ?? FADE_MS);
  cancelCurrent = done;
}

let epoch = 0;

/**
 * The menu clock's start, in ms on the document timeline (GDD §10.1a, UI-63). It is the moment
 * the boot intro's CSS loops started (first paint, which comes after navigation start), so Home's
 * orbits, rings and pulses continue the intro's in phase; 0 (the time origin) without an intro.
 */
export function getEpoch(): number {
  return epoch;
}

/** Set once by bootstrap, before Home first mounts. */
export function setEpoch(ms: number): void {
  epoch = ms;
}

/**
 * When the boot intro's loops started: its ring spin's start time, or 0 without an intro. A spin
 * created but not started yet (the script can run before the first frame) is waited for, at most
 * `maxWaitMs`.
 */
export async function introEpoch(doc: Document, maxWaitMs = 200): Promise<number> {
  const ring = doc.querySelector<Element & { getAnimations?: () => readonly unknown[] }>(
    '#boot-intro .core-orbits .ring',
  );
  if (typeof ring?.getAnimations !== 'function') return 0;
  for (const a of ring.getAnimations()) {
    const anim = a as { animationName?: unknown; startTime?: unknown; ready?: unknown };
    if (anim.animationName !== 'spin') continue;
    if (typeof anim.startTime !== 'number' && anim.ready instanceof Promise) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        anim.ready.catch(() => undefined),
        new Promise((r) => (timer = setTimeout(r, maxWaitMs))),
      ]);
      clearTimeout(timer);
    }
    return typeof anim.startTime === 'number' ? anim.startTime : 0;
  }
  return 0;
}

/** `--phase` value: negative seconds since the epoch, so a remounted loop continues in phase. */
export function phaseVar(now: number, from: number = epoch): string {
  return `-${Math.max(0, (now - from) / 1000).toFixed(3)}s`;
}

/**
 * Start a freshly mounted screen's looping animations at `at`, the time its `--phase` was taken
 * (UI-63). A CSS animation only starts on a frame after the screen renders (two or three later on
 * a busy boot), and every frame of that lag would put the loops behind the clock; pinned, they
 * continue exactly. Entrances (finite) and loops already running are left alone. Call from a
 * layout effect.
 */
export function pinLoops(root: Element, at: number): void {
  const get = (root as { getAnimations?: (o: { subtree: boolean }) => readonly Animation[] })
    .getAnimations;
  if (typeof get !== 'function') return;
  for (const a of get.call(root, { subtree: true })) {
    if (a.startTime !== null || a.effect?.getTiming().iterations !== Infinity) continue;
    a.startTime = at;
  }
}

const visited = new Set<string>();

/** True only the first time a screen mounts this session (entrance animations play once). */
export function firstVisit(screen: string): boolean {
  if (visited.has(screen)) return false;
  visited.add(screen);
  return true;
}

/** Tests only: forget which screens were visited. */
export function resetVisits(): void {
  visited.clear();
}
