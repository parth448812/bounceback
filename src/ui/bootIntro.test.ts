// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  INTRO_END_MS,
  INTRO_LAND_MS,
  INTRO_OUT_MS,
  finishIntro,
  flip,
  introDelay,
  type Box,
} from './bootIntro';
import { FLOATERS } from './screens/Home';
import { phaseVar } from './transition';

const html = readFileSync(join(__dirname, '../../index.html'), 'utf8');

function rect(el: Element, b: Box) {
  (el as HTMLElement).getBoundingClientRect = () =>
    ({
      ...b,
      left: b.x,
      top: b.y,
      right: b.x + b.w,
      bottom: b.y + b.h,
      width: b.w,
      height: b.h,
    }) as unknown as DOMRect;
}

function setup(opts: { home?: boolean; intro?: boolean } = {}) {
  const root = document.documentElement;
  root.dataset['intro'] = 'play';
  document.body.innerHTML =
    (opts.home === false
      ? ''
      : '<main class="screen home"><h1 class="home-title">Bounceback</h1><div class="core-stage"></div></main>') +
    (opts.intro === false
      ? ''
      : '<div id="boot-intro"><div class="bi-bg"></div><div class="bi-title">Bounceback</div><div class="bi-scene"></div></div>');
  const scene = document.querySelector<HTMLElement>('.bi-scene');
  const title = document.querySelector<HTMLElement>('.bi-title');
  if (scene) rect(scene, { x: 31, y: 258, w: 328, h: 328 });
  if (title) rect(title, { x: 80, y: 150, w: 230, h: 56 });
  const stage = document.querySelector('.core-stage');
  const homeTitle = document.querySelector('.home-title');
  if (stage) rect(stage, { x: 31, y: 162, w: 328, h: 328 });
  if (homeTitle) rect(homeTitle, { x: 80, y: 100, w: 230, h: 56 });
  const waits: [number, string | undefined][] = [];
  const wait = (ms: number) => {
    waits.push([ms, root.dataset['intro']]);
    return Promise.resolve();
  };
  return { root, scene, title, waits, wait };
}

describe('boot intro (GDD §10.1a)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    delete document.documentElement.dataset['intro'];
  });

  it('UI-45 index.html carries the intro: aria-hidden, Home floaters, the title, data-intro="play"', () => {
    expect(html).toMatch(/<html[^>]*data-intro="play"/);
    const intro = /<div id="boot-intro"[^>]*>([\s\S]*?)<!-- \/boot-intro -->/.exec(html);
    expect(intro).not.toBeNull();
    expect(html).toMatch(/<div id="boot-intro"[^>]*aria-hidden="true"/);
    const body = intro?.[1] ?? '';
    // A floater the ball hits counts down to Home's number: <b class="bi-was">7</b><b class="bi-now">6</b>.
    const floaters = [...body.matchAll(/class="floater"\s*style="([^"]*)"\s*>([\s\S]*?)<\/span/g)];
    expect(floaters).toHaveLength(FLOATERS.length);
    floaters.forEach((m, i) => {
      const [x, y, step, hp, tilt] = FLOATERS[i] ?? [];
      const style = (m[1] ?? '').replace(/\s+/g, ' ');
      expect(style).toContain(`left: ${x}%`);
      expect(style).toContain(`top: ${y}%`);
      expect(style).toContain(`var(--ramp-${step})`);
      expect(style).toContain(`--tilt: ${tilt}deg`);
      const inner = m[2] ?? '';
      const now = /<b class="bi-now">(\d+)<\/b>/.exec(inner)?.[1] ?? inner.trim();
      expect(Number(now)).toBe(hp);
      const was = /<b class="bi-was">(\d+)<\/b>/.exec(inner)?.[1];
      if (was !== undefined) expect(Number(was)).toBe((hp ?? 0) + 1);
    });
    const letters = [...body.matchAll(/<span style="--i: \d+">(\w)<\/span\s*>/g)].map((m) => m[1]);
    expect(letters.join('')).toBe('Bounceback');
    expect(html.indexOf('boot-intro.css')).toBeLessThan(html.indexOf('styles.css'));
  });

  it('UI-45 introDelay waits for the landing, never negative, not at all under Reduced motion', () => {
    expect(introDelay(0, false)).toBe(INTRO_LAND_MS);
    expect(introDelay(400, false)).toBe(INTRO_LAND_MS - 400);
    expect(introDelay(INTRO_LAND_MS + 500, false)).toBe(0);
    expect(introDelay(100, true)).toBe(0);
  });

  it('UI-45 flip maps one box centre and width onto another', () => {
    expect(flip({ x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 100, h: 100 })).toBe(
      'translate(0px, 0px) scale(1)',
    );
    expect(flip({ x: 0, y: 0, w: 100, h: 100 }, { x: 50, y: 20, w: 50, h: 50 })).toBe(
      'translate(25px, -5px) scale(0.5)',
    );
  });

  it('UI-45 finishIntro: play → out (scene and title glide onto Home) → done, then the intro is gone', async () => {
    const s = setup();
    await finishIntro(document, { elapsedMs: 300, reducedMotion: false, wait: s.wait });
    expect(s.waits).toEqual([
      [INTRO_LAND_MS - 300, 'play'],
      [INTRO_OUT_MS, 'out'],
      [INTRO_END_MS, 'done'],
    ]);
    expect(s.scene?.style.transform).toBe('translate(0px, -96px) scale(1)');
    expect(s.title?.style.transform).toBe('translate(0px, -50px) scale(1)');
    expect(document.getElementById('boot-intro')).toBeNull();
    expect(s.root.dataset['intro']).toBe('done');
  });

  it('UI-45 finishIntro under Reduced motion skips the glide; without Home it just fades; without the intro it resolves', async () => {
    let s = setup();
    await finishIntro(document, { elapsedMs: 0, reducedMotion: true, wait: s.wait });
    expect(s.waits).toEqual([[INTRO_END_MS, 'done']]);
    expect(s.scene?.style.transform).toBe('');
    expect(document.getElementById('boot-intro')).toBeNull();

    s = setup({ home: false });
    await finishIntro(document, { elapsedMs: 2000, reducedMotion: false, wait: s.wait });
    expect(s.waits).toEqual([[INTRO_END_MS, 'done']]);
    expect(document.getElementById('boot-intro')).toBeNull();

    s = setup({ intro: false });
    await finishIntro(document, { elapsedMs: 0, reducedMotion: false, wait: s.wait });
    expect(s.waits).toEqual([]);
    expect(s.root.dataset['intro']).toBe('done');
  });

  it('UI-45 phaseVar defaults to the time origin, so Home continues the intro loops in phase', () => {
    expect(phaseVar(1500)).toBe('-1.500s');
  });
});
