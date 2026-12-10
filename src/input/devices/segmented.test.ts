// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SEGMENT_MAX_STRETCH, SEGMENT_RUBBER_PX, attachSegmentedDrag } from './segmented';

function rect(left: number, width: number): DOMRect {
  return {
    left,
    width,
    right: left + width,
    top: 0,
    bottom: 44,
    height: 44,
    x: left,
    y: 0,
  } as DOMRect;
}

function setup() {
  document.body.innerHTML = `
    <div id="root">
      <div class="g" data-segmented role="radiogroup">
        <button role="radio" id="a"></button><button role="radio" id="b"></button><button role="radio" id="c"></button>
      </div>
      <button id="other"></button>
    </div>`;
  const root = document.getElementById('root') as HTMLElement;
  const group = root.querySelector('.g') as HTMLElement;
  const opts = [...group.querySelectorAll<HTMLElement>('[role="radio"]')];
  opts.forEach((o, i) => {
    o.getBoundingClientRect = () => rect(i * 100, 100);
  });
  group.getBoundingClientRect = () => rect(0, 300);
  const clicks: string[] = [];
  for (const o of [...opts, root.querySelector('#other') as HTMLElement])
    o.addEventListener('click', () => clicks.push(o.id));
  const detach = attachSegmentedDrag(root);
  const fire = (el: Element, type: string, x: number, t = 0) => {
    const e = new PointerEvent(type, {
      pointerId: 3,
      clientX: x,
      clientY: 20,
      bubbles: true,
      button: 0,
    });
    Object.defineProperty(e, 'timeStamp', { value: t });
    el.dispatchEvent(e);
  };
  return { root, group, opts, clicks, detach, fire };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('segmented switch drag (Tech Spec §7.3)', () => {
  it('INP-11 dragging the thumb follows the finger, picks the option under it, and swallows the after-drag click', () => {
    const { group, opts, clicks, fire } = setup();
    const [a] = opts as [HTMLElement];
    fire(a, 'pointerdown', 50);
    fire(a, 'pointermove', 53); // under the 6 px slop: not a drag yet
    expect(group.hasAttribute('data-dragging')).toBe(false);
    fire(a, 'pointermove', 140);
    expect(group.hasAttribute('data-dragging')).toBe(true);
    expect(group.style.getPropertyValue('--seg-drag')).toBe('90px');
    expect(clicks).toEqual(['b']);
    fire(a, 'pointermove', 160); // still over b: no second click
    fire(a, 'pointermove', 400); // past the last option: rubber-banded, not clamped flat
    const past = parseFloat(group.style.getPropertyValue('--seg-drag'));
    expect(past).toBeGreaterThan(200);
    expect(past).toBeLessThanOrEqual(200 + SEGMENT_RUBBER_PX);
    expect(clicks).toEqual(['b', 'c']);
    fire(a, 'pointerup', 400);
    expect(group.hasAttribute('data-dragging')).toBe(false);
    expect(group.style.getPropertyValue('--seg-drag')).toBe('');
    a.click(); // the browser's click after the drag
    expect(clicks).toEqual(['b', 'c']);
  });

  it('INP-11 a tap is left to the button; presses elsewhere are ignored; detach removes the listeners', () => {
    const { root, group, opts, clicks, fire, detach } = setup();
    const b = opts[1] as HTMLElement;
    fire(b, 'pointerdown', 150);
    fire(b, 'pointerup', 152);
    b.click();
    expect(clicks).toEqual(['b']);
    const other = root.querySelector('#other') as HTMLElement;
    fire(other, 'pointerdown', 0);
    fire(other, 'pointermove', 250);
    expect(group.hasAttribute('data-dragging')).toBe(false);
    expect(clicks).toEqual(['b']);
    detach();
    const spy = vi.fn();
    opts[2]?.addEventListener('click', spy);
    fire(opts[0] as HTMLElement, 'pointerdown', 50);
    fire(opts[0] as HTMLElement, 'pointermove', 250);
    expect(spy).not.toHaveBeenCalled();
  });

  it('INP-13 the thumb keeps its grab point, stretches with speed, and a flick lands on the next option', async () => {
    const { group, opts, clicks, fire } = setup();
    const [a, b] = opts as [HTMLElement, HTMLElement];
    b.setAttribute('aria-checked', 'true');
    // Grabbed 20 px right of b's centre: the thumb moves by the finger's travel, no jump.
    fire(b, 'pointerdown', 170, 0);
    fire(b, 'pointermove', 180, 16);
    expect(group.style.getPropertyValue('--seg-drag')).toBe('110px');
    expect(clicks).toEqual([]);
    // Fast travel stretches the thumb; the stretch is capped.
    fire(b, 'pointermove', 230, 32);
    const stretch = parseFloat(group.style.getPropertyValue('--seg-stretch'));
    expect(stretch).toBeGreaterThan(1);
    expect(stretch).toBeLessThanOrEqual(1 + SEGMENT_MAX_STRETCH);
    fire(b, 'pointerup', 230, 40);
    expect(group.style.getPropertyValue('--seg-stretch')).toBe('');
    await new Promise((r) => setTimeout(r, 0)); // the after-drag click guard lapses
    // A flick from a towards b: released over a, it carries on to b.
    clicks.length = 0;
    b.removeAttribute('aria-checked');
    a.setAttribute('aria-checked', 'true');
    fire(a, 'pointerdown', 50, 100);
    fire(a, 'pointermove', 60, 116);
    fire(a, 'pointermove', 90, 132);
    expect(clicks).toEqual([]);
    fire(a, 'pointerup', 90, 140);
    expect(clicks).toEqual(['b']);
    // The same drag released after a pause stays where the finger left it.
    clicks.length = 0;
    fire(a, 'pointerdown', 50, 1000);
    fire(a, 'pointermove', 60, 1016);
    fire(a, 'pointermove', 90, 1032);
    fire(a, 'pointerup', 90, 1300);
    expect(clicks).toEqual([]);
  });
});
