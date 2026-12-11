// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Home } from './screens/Home';
import { resetOrbitLook } from './orbitMotion';

const noop = () => undefined;
const base = {
  hasActiveRun: false,
  best: 12,
  runs: 7,
  coins: 31,
  reducedMotion: false,
  onEndless: noop,
  onResume: noop,
  onSettings: noop,
  onLevels: noop,
  onShop: noop,
  difficulty: 'easy' as const,
  onDifficulty: noop,
  nextLevel: 3,
  stars: 7,
  maxStars: 300,
};

let animated: Element[] = [];
beforeEach(() => {
  animated = [];
  resetOrbitLook();
  Element.prototype.animate = function (this: Element) {
    animated.push(this);
    return { finished: Promise.resolve(), cancel: noop } as unknown as Animation;
  } as typeof Element.prototype.animate;
});
afterEach(cleanup);

const flick = (root: Element, orbit: number, speed: number) => {
  root
    .querySelector('[data-orbits]')
    ?.dispatchEvent(new CustomEvent('orbitflick', { detail: { orbit, speed } }));
};
const tap = (root: Element, orbit: number, ball: number) => {
  root
    .querySelector('[data-orbits]')
    ?.dispatchEvent(new CustomEvent('orbittap', { detail: { orbit, ball } }));
};

describe('Home orbits (GDD §10.1)', () => {
  it('UI-65 Classic look: every orbit has a kick layer of plain balls; no beat without music', () => {
    const { container } = render(<Home {...base} />);
    const orbits = container.querySelectorAll('.core-orbits .orbit');
    expect(orbits).toHaveLength(3);
    for (const o of orbits) expect(o.querySelector(':scope > .orbit-kick')).not.toBeNull();
    const balls = container.querySelectorAll('[data-orbit-ball]');
    expect([...balls].map((b) => b.getAttribute('data-orbit-ball'))).toEqual([
      '0-0',
      '0-1',
      '1-0',
      '1-1',
      '2-0',
    ]);
    expect(container.querySelector('.core-orbits')?.hasAttribute('data-look')).toBe(false);
    expect(container.querySelector('[data-orbit-ball] svg, .tdot')).toBeNull();
    expect(container.querySelector('.home.beat')).toBeNull();
  });

  it('UI-65 My ball: the equipped skin in every ball and the trail dots behind it', () => {
    const { container } = render(
      <Home
        {...base}
        orbitLook="ball"
        equipped={{ ball: 'ball.basketball', trail: 'trail.ember' }}
      />,
    );
    expect(container.querySelector('.core-orbits')?.getAttribute('data-look')).toBe('ball');
    const balls = container.querySelectorAll('[data-orbit-ball]');
    for (const b of balls) expect(b.querySelector('svg')).not.toBeNull(); // the art skin
    // Ember is 6 dots long, behind every ball.
    expect(container.querySelectorAll('.tdot')).toHaveLength(6 * balls.length);
    // A colour skin is drawn with its CSS, and no trail means no dots.
    cleanup();
    const plain = render(
      <Home {...base} orbitLook="ball" equipped={{ ball: 'ball.cherry', trail: 'trail.none' }} />,
    );
    const b0 = plain.container.querySelector<HTMLElement>('[data-orbit-ball="0-0"] .orbit-skin');
    expect(b0?.style.background).toBe('#ff4d5e');
    expect(plain.container.querySelector('.tdot')).toBeNull();
  });

  it('UI-65 with music the rings and Core follow its beat', () => {
    const { container } = render(<Home {...base} beat={() => ({ bpm: 120, origin: 400 })} />);
    const home = container.querySelector<HTMLElement>('.home');
    expect(home?.classList.contains('beat')).toBe(true);
    expect(home?.style.getPropertyValue('--beat')).toBe('0.500s');
    expect(container.querySelector('.beat-wave')).not.toBeNull();
  });

  it('UI-65 a flick kicks its orbit and a tap sparks its ball, each with a haptic; not under Reduced motion', () => {
    const touched = vi.fn();
    const { container } = render(<Home {...base} onOrbitTouch={touched} />);
    flick(container, 1, 2);
    const kick1 = container.querySelector('.orbit.o2 > .orbit-kick');
    expect(animated).toContain(kick1);
    expect(touched).toHaveBeenCalledTimes(1);
    tap(container, 0, 1);
    const ball = container.querySelector('[data-orbit-ball="0-1"]');
    expect(ball?.querySelector('.orbit-spark')).not.toBeNull();
    expect(animated).toContain(ball);
    expect(touched).toHaveBeenCalledTimes(2);
    cleanup();
    animated = [];
    const still = render(<Home {...base} reducedMotion onOrbitTouch={touched} />);
    flick(still.container, 1, 2);
    tap(still.container, 0, 1);
    expect(animated).toEqual([]);
    expect(touched).toHaveBeenCalledTimes(2);
    expect(still.container.querySelector('.orbit-spark')).toBeNull();
  });

  it('UI-65 a newly equipped ball pops into the orbits the next time Home shows', () => {
    const one = render(
      <Home {...base} orbitLook="ball" equipped={{ ball: 'ball.cherry', trail: 'trail.none' }} />,
    );
    expect(animated).toEqual([]); // first look this session: no pop
    one.unmount();
    const same = render(
      <Home {...base} orbitLook="ball" equipped={{ ball: 'ball.cherry', trail: 'trail.none' }} />,
    );
    expect(animated).toEqual([]);
    same.unmount();
    const changed = render(
      <Home {...base} orbitLook="ball" equipped={{ ball: 'ball.lime', trail: 'trail.none' }} />,
    );
    const balls = [...changed.container.querySelectorAll('[data-orbit-ball]')];
    for (const b of balls) expect(animated).toContain(b);
  });
});
