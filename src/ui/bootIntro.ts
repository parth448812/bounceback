// Boot intro handoff (GDD §10.1a, Tech Spec §8). The intro itself is static HTML + CSS in
// index.html (boot-intro.css) so it plays before any script runs; this only hands it over to Home.

/** When the intro's scene has settled (ms since navigation). */
export const INTRO_LAND_MS = 1450;
/** The glide onto Home's Core and title. Matches `--bi-out` in boot-intro.css. */
export const INTRO_OUT_MS = 360;
/** The final fade. Matches `--bi-end` in boot-intro.css. */
export const INTRO_END_MS = 160;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How long to keep playing before the handoff. */
export function introDelay(elapsedMs: number, reducedMotion: boolean): number {
  return reducedMotion ? 0 : Math.max(0, INTRO_LAND_MS - elapsedMs);
}

const round = (v: number) => Math.round(v * 1000) / 1000;

/** The transform (origin at the box centre) that puts `from`'s centre and width onto `to`. */
export function flip(from: Box, to: Box): string {
  const dx = to.x + to.w / 2 - (from.x + from.w / 2);
  const dy = to.y + to.h / 2 - (from.y + from.h / 2);
  const s = from.w > 0 ? to.w / from.w : 1;
  return `translate(${round(dx)}px, ${round(dy)}px) scale(${round(s)})`;
}

function box(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

export interface FinishOptions {
  /** ms since navigation (the intro's own clock). */
  elapsedMs: number;
  reducedMotion: boolean;
  wait: (ms: number) => Promise<void>;
}

/**
 * Hand the intro over to Home: `play` → `out` (glide) → `done` (fade, then removed).
 * Call once Home has rendered. `<html data-intro>` drives the CSS states.
 */
export async function finishIntro(doc: Document, o: FinishOptions): Promise<void> {
  const html = doc.documentElement;
  const intro = doc.getElementById('boot-intro');
  if (!intro) {
    html.dataset['intro'] = 'done';
    return;
  }
  if (!o.reducedMotion) {
    const delay = introDelay(o.elapsedMs, false);
    if (delay > 0) await o.wait(delay);
  }
  const scene = intro.querySelector<HTMLElement>('.bi-scene');
  const title = intro.querySelector<HTMLElement>('.bi-title');
  const stage = doc.querySelector('.home .core-stage');
  const homeTitle = doc.querySelector('.home .home-title');
  if (!o.reducedMotion && scene && title && stage && homeTitle) {
    scene.style.transform = flip(box(scene), box(stage));
    title.style.transform = flip(box(title), box(homeTitle));
    html.dataset['intro'] = 'out';
    await o.wait(INTRO_OUT_MS);
  }
  html.dataset['intro'] = 'done';
  await o.wait(INTRO_END_MS);
  intro.remove();
}
