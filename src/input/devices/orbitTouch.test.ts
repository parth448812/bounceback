// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { FLICK_MIN, ORBIT_RADII, attachOrbitTouch, orbitAt } from './orbitTouch';

const SIZE = 300;

function rect(el: Element, x: number, y: number, w: number, h: number) {
  (el as HTMLElement).getBoundingClientRect = () =>
    ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h }) as DOMRect;
}

function setup() {
  document.documentElement.className = '';
  document.body.innerHTML = `
    <main id="root">
      <div class="core-stage" data-orbits>
        <div class="core-orbits">
          <div class="orbit o1"><div class="orbit-kick"><b data-orbit-ball="0-0"></b><b data-orbit-ball="0-1"></b></div></div>
          <div class="orbit o2"><div class="orbit-kick"><b data-orbit-ball="1-0"></b></div></div>
          <span class="floater" id="floater">3</span>
        </div>
        <button id="core" type="button">Core</button>
      </div>
    </main>`;
  const root = document.getElementById('root') as HTMLElement;
  const stage = root.querySelector('[data-orbits]') as HTMLElement;
  rect(stage, 0, 0, SIZE, SIZE);
  // The o1 ball at the top of its orbit, the other at the bottom; o2's at its right.
  const r1 = ORBIT_RADII[0] * SIZE;
  const r2 = ORBIT_RADII[1] * SIZE;
  rect(root.querySelector('[data-orbit-ball="0-0"]') as Element, 150 - 6, 150 - r1 - 6, 12, 12);
  rect(root.querySelector('[data-orbit-ball="0-1"]') as Element, 150 - 6, 150 + r1 - 6, 12, 12);
  rect(root.querySelector('[data-orbit-ball="1-0"]') as Element, 150 + r2 - 6, 150 - 6, 12, 12);
  let t = 1000;
  const detach = attachOrbitTouch(root, { now: () => t });
  const events: { type: string; detail: unknown }[] = [];
  for (const type of ['orbitflick', 'orbittap'])
    stage.addEventListener(type, (e) => events.push({ type, detail: (e as CustomEvent).detail }));
  const fire = (el: Element, type: string, x: number, y: number) => {
    el.dispatchEvent(
      new PointerEvent(type, { pointerId: 3, clientX: x, clientY: y, bubbles: true, button: 0 }),
    );
  };
  /** A drag along a circle of radius r from angle a0 to a1 (turns, 0 = top, clockwise) over ms. */
  const arc = (r: number, a0: number, a1: number, ms: number, steps = 8) => {
    const at = (a: number): [number, number] => [
      150 + Math.sin(a * 2 * Math.PI) * r,
      150 - Math.cos(a * 2 * Math.PI) * r,
    ];
    const [x0, y0] = at(a0);
    fire(stage, 'pointerdown', x0, y0);
    for (let k = 1; k <= steps; k++) {
      t += ms / steps;
      const [x, y] = at(a0 + ((a1 - a0) * k) / steps);
      fire(window.document.body, 'pointermove', x, y);
    }
    const [x1, y1] = at(a1);
    fire(window.document.body, 'pointerup', x1, y1);
  };
  return {
    root,
    stage,
    events,
    detach,
    fire,
    arc,
    tick: (ms: number) => {
      t += ms;
    },
  };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('Home orbit touch (Tech Spec §7.3)', () => {
  it('INP-19 orbitAt picks the orbit band under the finger, nothing on the Core, between bands or outside', () => {
    expect(orbitAt(0, -0.46 * SIZE, SIZE)).toBe(0);
    expect(orbitAt(0.36 * SIZE, 0, SIZE)).toBe(1);
    expect(orbitAt(-0.26 * SIZE * 0.7071, 0.26 * SIZE * 0.7071, SIZE)).toBe(2);
    expect(orbitAt(0, -0.49 * SIZE, SIZE)).toBe(0); // within the band
    expect(orbitAt(0, 0, SIZE)).toBeNull(); // the Core
    expect(orbitAt(0, 0.1 * SIZE, SIZE)).toBeNull();
    expect(orbitAt(0, 0.6 * SIZE, SIZE)).toBeNull(); // outside
  });

  it('INP-19 a drag along an orbit dispatches one flick with its angular speed and direction', () => {
    const s = setup();
    // A quarter turn clockwise on o1 in 250 ms: 1 turn/s.
    s.arc(ORBIT_RADII[0] * SIZE, 0.05, 0.3, 250);
    expect(s.events).toHaveLength(1);
    const e = s.events[0] as { type: string; detail: { orbit: number; speed: number } };
    expect(e.type).toBe('orbitflick');
    expect(e.detail.orbit).toBe(0);
    expect(e.detail.speed).toBeCloseTo(1, 1);
    // Counter-clockwise on o2: negative.
    s.events.length = 0;
    s.arc(ORBIT_RADII[1] * SIZE, 0.7, 0.5, 200);
    const back = s.events[0] as { type: string; detail: { orbit: number; speed: number } };
    expect(back.detail.orbit).toBe(1);
    expect(back.detail.speed).toBeCloseTo(-1, 1);
    s.detach();
  });

  it('INP-19 a slow drag is no flick; a quick tap next to a ball taps that ball', () => {
    const s = setup();
    // FLICK_MIN turns/s is the floor: a tenth of it dispatches nothing.
    s.arc(ORBIT_RADII[0] * SIZE, 0.1, 0.1 + FLICK_MIN / 10, 1000);
    expect(s.events).toEqual([]);
    // Tap 8 px from o2's ball.
    const r2 = ORBIT_RADII[1] * SIZE;
    s.fire(s.stage, 'pointerdown', 150 + r2 + 8, 150);
    s.tick(80);
    s.fire(s.stage, 'pointerup', 150 + r2 + 8, 150);
    expect(s.events).toEqual([{ type: 'orbittap', detail: { orbit: 1, ball: 0 } }]);
    // A long press is not a tap.
    s.events.length = 0;
    s.fire(s.stage, 'pointerdown', 150 + r2 + 8, 150);
    s.tick(900);
    s.fire(s.stage, 'pointerup', 150 + r2 + 8, 150);
    expect(s.events).toEqual([]);
    s.detach();
  });

  it('INP-19 presses on buttons and floaters, and everything under Reduced motion, are left alone', () => {
    const s = setup();
    const r1 = ORBIT_RADII[0] * SIZE;
    const core = s.root.querySelector('#core') as HTMLElement;
    const floater = s.root.querySelector('#floater') as HTMLElement;
    for (const el of [core, floater]) {
      s.fire(el, 'pointerdown', 150, 150 - r1);
      s.tick(50);
      s.fire(el, 'pointerup', 150, 150 - r1);
    }
    expect(s.events).toEqual([]);
    document.documentElement.classList.add('reduce-motion');
    s.arc(r1, 0.05, 0.3, 250);
    s.fire(s.stage, 'pointerdown', 150, 150 - r1);
    s.fire(s.stage, 'pointerup', 150, 150 - r1);
    expect(s.events).toEqual([]);
    s.detach();
  });
});
