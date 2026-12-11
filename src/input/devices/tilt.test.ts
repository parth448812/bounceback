// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { TILT_MAX_DEG, attachTiltDrag, tiltFor } from './tilt';

function setup() {
  document.documentElement.className = '';
  document.body.innerHTML = `
    <div id="root">
      <button id="card" data-tilt><span id="inner">x</span></button>
      <button id="other"></button>
    </div>`;
  const root = document.getElementById('root') as HTMLElement;
  const card = root.querySelector('#card') as HTMLElement;
  const inner = root.querySelector('#inner') as HTMLElement;
  const clicks: string[] = [];
  for (const b of root.querySelectorAll('button'))
    b.addEventListener('click', () => clicks.push(b.id));
  const detach = attachTiltDrag(root);
  const fire = (el: Element, type: string, x: number, y: number) => {
    el.dispatchEvent(
      new PointerEvent(type, { pointerId: 4, clientX: x, clientY: y, bubbles: true, button: 0 }),
    );
  };
  const click = (el: HTMLElement) => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  };
  return { root, card, inner, clicks, detach, fire, click };
}

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.className = '';
});

describe('tilt cards (Tech Spec §7.3)', () => {
  it('INP-17 tiltFor maps travel to degrees and clamps to TILT_MAX_DEG', () => {
    expect(tiltFor(50, -60)).toEqual({ x: 10, y: 10 });
    expect(tiltFor(0, 0)).toEqual({ x: 0, y: 0 });
    expect(tiltFor(1000, 1000)).toEqual({ x: -TILT_MAX_DEG, y: TILT_MAX_DEG });
    expect(tiltFor(-1000, -1000)).toEqual({ x: TILT_MAX_DEG, y: -TILT_MAX_DEG });
    expect(TILT_MAX_DEG).toBe(18);
  });

  it('INP-17 a drag tilts the card, clears on release and swallows the after-drag click', async () => {
    const { card, inner, clicks, fire, click } = setup();
    fire(inner, 'pointerdown', 100, 100);
    fire(inner, 'pointermove', 103, 102); // under the 6 px slop
    expect(card.hasAttribute('data-tilting')).toBe(false);
    expect(card.style.getPropertyValue('--tilt-x')).toBe('');
    fire(inner, 'pointermove', 150, 40);
    expect(card.hasAttribute('data-tilting')).toBe(true);
    expect(card.style.getPropertyValue('--tilt-x')).toBe('10deg');
    expect(card.style.getPropertyValue('--tilt-y')).toBe('10deg');
    fire(inner, 'pointerup', 150, 40);
    expect(card.hasAttribute('data-tilting')).toBe(false);
    expect(card.style.getPropertyValue('--tilt-x')).toBe('');
    click(card); // the browser's click after the drag: no flip
    expect(clicks).toEqual([]);
    await new Promise((r) => setTimeout(r, 1));
    click(card); // a later, real tap still works
    expect(clicks).toEqual(['card']);
  });

  it('INP-17 a tap is left to the button; other presses, Reduced motion and detach are ignored', () => {
    const { root, card, clicks, fire, click, detach } = setup();
    fire(card, 'pointerdown', 10, 10);
    fire(card, 'pointerup', 12, 11);
    click(card);
    expect(clicks).toEqual(['card']);
    const other = root.querySelector('#other') as HTMLElement;
    fire(other, 'pointerdown', 0, 0);
    fire(other, 'pointermove', 200, 200);
    expect(card.hasAttribute('data-tilting')).toBe(false);
    fire(other, 'pointerup', 200, 200);
    document.documentElement.classList.add('reduce-motion');
    fire(card, 'pointerdown', 0, 0);
    fire(card, 'pointermove', 200, 200);
    expect(card.hasAttribute('data-tilting')).toBe(false);
    fire(card, 'pointerup', 200, 200);
    document.documentElement.classList.remove('reduce-motion');
    detach();
    fire(card, 'pointerdown', 0, 0);
    fire(card, 'pointermove', 200, 200);
    expect(card.hasAttribute('data-tilting')).toBe(false);
  });
});
