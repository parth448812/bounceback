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

/** When the UI module loaded: the shared clock for menu loop animations. */
export const EPOCH = typeof performance === 'undefined' ? 0 : performance.now();

/** `--phase` value: negative seconds since the epoch, so a remounted loop continues in phase. */
export function phaseVar(now: number, epoch: number = EPOCH): string {
  return `-${Math.max(0, (now - epoch) / 1000).toFixed(3)}s`;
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
