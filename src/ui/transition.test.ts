// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  crossfade,
  firstVisit,
  getEpoch,
  introEpoch,
  pinLoops,
  phaseVar,
  resetVisits,
  setEpoch,
} from './transition';

function setup() {
  document.documentElement.removeAttribute('data-transitioning');
  document.body.innerHTML =
    '<div class="ui-root"><main class="screen home" data-screen="HOME" data-testid="home" id="h">' +
    '<button data-testid="core">Core</button></main></div><div class="ui-fade"></div>';
  const root = document.querySelector<HTMLElement>('.ui-root');
  const layer = document.querySelector<HTMLElement>('.ui-fade');
  if (!root || !layer) throw new Error('setup');
  return { root, layer };
}

describe('screen transitions (GDD §10.1)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('UI-15 crossfade clones the outgoing UI into an inert layer, then removes it', () => {
    vi.useFakeTimers();
    const { root, layer } = setup();
    crossfade(root, layer, { reducedMotion: false, from: 'HOME', to: 'LEVEL_MAP', phase: '-2s' });
    const clone = layer.firstElementChild as HTMLElement;
    expect(clone).not.toBeNull();
    expect(clone.classList.contains('home')).toBe(true);
    expect(clone.hasAttribute('inert')).toBe(true);
    expect(clone.getAttribute('aria-hidden')).toBe('true');
    expect(layer.querySelector('[data-testid], [data-screen], [id]')).toBeNull();
    expect(clone.style.getPropertyValue('--phase')).toBe('-2s');
    // The live screen is untouched.
    expect(root.querySelector('[data-testid="home"]')).not.toBeNull();
    expect(document.documentElement.dataset['transitioning']).toBe('1');
    vi.advanceTimersByTime(400);
    expect(layer.childElementCount).toBe(0);
    expect(document.documentElement.dataset['transitioning']).toBeUndefined();
  });

  it('UI-15 a second crossfade cancels the first; Reduced motion and GAME → PAUSED make no clone', () => {
    vi.useFakeTimers();
    const { root, layer } = setup();
    crossfade(root, layer, { reducedMotion: false, from: 'HOME', to: 'SETTINGS', phase: '0s' });
    crossfade(root, layer, { reducedMotion: false, from: 'SETTINGS', to: 'HOME', phase: '0s' });
    expect(layer.childElementCount).toBe(1);
    vi.advanceTimersByTime(400);
    expect(layer.childElementCount).toBe(0);

    crossfade(root, layer, { reducedMotion: true, from: 'HOME', to: 'SETTINGS', phase: '0s' });
    expect(layer.childElementCount).toBe(0);
    expect(document.documentElement.dataset['transitioning']).toBeUndefined();
    crossfade(root, layer, { reducedMotion: false, from: 'GAME', to: 'PAUSED', phase: '0s' });
    expect(layer.childElementCount).toBe(0);
    expect(document.documentElement.dataset['transitioning']).toBeUndefined();
  });

  it('UI-19 phaseVar is the negative time since the epoch; firstVisit is true once per screen', () => {
    expect(phaseVar(3500, 2000)).toBe('-1.500s');
    expect(phaseVar(2000, 2000)).toBe('-0.000s');
    resetVisits();
    expect(firstVisit('HOME')).toBe(true);
    expect(firstVisit('HOME')).toBe(false);
    expect(firstVisit('LEVEL_MAP')).toBe(true);
  });

  it("UI-63 the menu clock starts when the boot intro's loops started, not at the time origin", async () => {
    document.body.innerHTML =
      '<div id="boot-intro"><div class="core-orbits"><i class="ring r1"></i></div></div>';
    const ring = document.querySelector('#boot-intro .ring');
    if (!ring) throw new Error('setup');
    const stub = (anims: unknown[] | undefined) => {
      (ring as unknown as { getAnimations?: (() => unknown[]) | undefined }).getAnimations =
        anims && (() => anims);
    };
    // The intro's CSS loops begin at first paint (here 412 ms after navigation), not at 0.
    stub([
      { animationName: 'bi-pop', startTime: 1500 },
      { animationName: 'spin', startTime: 412 },
    ]);
    expect(await introEpoch(document)).toBe(412);
    // Created but not started (the script ran before the first frame): wait until it starts.
    const pending: { animationName: string; startTime: number | null; ready: Promise<void> } = {
      animationName: 'spin',
      startTime: null,
      ready: Promise.resolve().then(() => {
        pending.startTime = 433;
      }),
    };
    stub([pending]);
    expect(await introEpoch(document)).toBe(433);
    // Never starts: give up after the wait, at the time origin.
    stub([{ animationName: 'spin', startTime: null, ready: new Promise(() => undefined) }]);
    expect(await introEpoch(document, 5)).toBe(0);
    // No Web Animations API, or no intro: the time origin.
    stub(undefined);
    expect(await introEpoch(document)).toBe(0);
    document.body.innerHTML = '';
    expect(await introEpoch(document)).toBe(0);
    // phaseVar measures from the epoch the boot set, so Home picks up the intro's loops in phase.
    setEpoch(412);
    try {
      expect(getEpoch()).toBe(412);
      expect(phaseVar(1912)).toBe('-1.500s');
      expect(phaseVar(100)).toBe('-0.000s');
    } finally {
      setEpoch(0);
    }
  });

  it("UI-63 pinLoops starts a fresh screen's loops at its mount time, so --phase is exact", () => {
    document.body.innerHTML = '<main class="home"></main>';
    const main = document.querySelector('main');
    if (!main) throw new Error('setup');
    const anim = (iterations: number, startTime: number | null) => ({
      startTime,
      effect: { getTiming: () => ({ iterations }) },
    });
    const loop = anim(Infinity, null);
    const entrance = anim(1, null);
    const running = anim(Infinity, 120);
    let opts: unknown;
    (main as unknown as { getAnimations: (o: unknown) => unknown[] }).getAnimations = (o) => {
      opts = o;
      return [loop, entrance, running];
    };
    pinLoops(main, 812.5);
    expect(opts).toEqual({ subtree: true });
    // A pending loop starts at the time its --phase was taken (not a frame or two later).
    expect(loop.startTime).toBe(812.5);
    // Entrances and loops already running are left alone.
    expect(entrance.startTime).toBeNull();
    expect(running.startTime).toBe(120);
    // No Web Animations API: nothing to do (--phase alone, as before).
    (main as unknown as { getAnimations?: unknown }).getAnimations = undefined;
    expect(() => {
      pinLoops(main, 1);
    }).not.toThrow();
  });

  it('UI-63 Home orbits and rings spin on the compositor-safe transform channel', () => {
    const css = readFileSync(join(__dirname, 'styles.css'), 'utf8');
    const rule = (sel: string) => {
      const i = css.indexOf(`\n${sel} {`);
      if (i < 0) throw new Error(`no rule ${sel}`);
      return css.slice(i, css.indexOf('}', i));
    };
    // Both ends spelled out, on `transform` (WebKit bug 245147: a lone `to { rotate }` stutters).
    const kf = css.slice(
      css.indexOf('@keyframes orbit-spin'),
      css.indexOf('@keyframes orbit-spin') + 200,
    );
    expect(kf).toMatch(/from\s*{\s*transform:\s*rotate\(0deg\);?\s*}/);
    expect(kf).toMatch(/to\s*{\s*transform:\s*rotate\(360deg\);?\s*}/);
    for (const sel of ['.core-orbits .ring', '.orbit']) {
      expect(rule(sel)).toMatch(
        /animation: orbit-spin [\d.]+s linear var\(--phase, 0s\) infinite;/,
      );
      expect(rule(sel)).toContain('will-change: transform;');
    }
  });
});
