// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { FakeClock } from '../../../tests/support/fakes';
import type { InputMode, Intent } from '../intents';
import { attachAimSlider } from './aimSlider';
import { KeysDevice } from './keys';

afterEach(() => {
  document.body.innerHTML = '';
});

function slider(deg: number): HTMLInputElement {
  const el = document.createElement('input');
  el.type = 'range';
  el.min = '8';
  el.max = '172';
  el.step = '0.1';
  el.value = String(deg);
  el.dataset['aim'] = String(deg);
  el.setAttribute('data-aim-slider', '');
  return el;
}

describe('aim slider device (RULE-AIM-07, QA-T6-06)', () => {
  it('INP-16 a VoiceOver adjust of the aim slider turns the aim by the same angle (higher = left)', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const out: Intent[] = [];
    const detach = attachAimSlider(root, (i) => out.push(i));
    const el = slider(90);
    root.append(el);
    el.value = '90.1';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.value = '89.6';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    expect(out).toEqual([
      { t: 'AimNudge', deg: -0.1 },
      { t: 'AimNudge', deg: 0.5 },
    ]);
    // No change, or another range input: nothing.
    el.dispatchEvent(new Event('input', { bubbles: true }));
    const other = slider(50);
    other.removeAttribute('data-aim-slider');
    root.append(other);
    other.value = '60';
    other.dispatchEvent(new Event('input', { bubbles: true }));
    expect(out).toHaveLength(2);
    detach();
    el.value = '100';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    expect(out).toHaveLength(2);
  });

  it('INP-16 arrow keys on a focused slider are ours (Nav in menus, aim in game); text fields keep theirs', () => {
    const out: Intent[] = [];
    let mode: InputMode = 'menu';
    const dev = new KeysDevice({ mode: () => mode }, (i) => out.push(i), new FakeClock(0));
    const detach = dev.attach(window);
    const range = slider(5);
    const box = document.createElement('input');
    box.type = 'checkbox';
    const text = document.createElement('input');
    document.body.append(range, box, text);
    const press = (el: Element, key: string): KeyboardEvent => {
      const e = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
      el.dispatchEvent(e);
      el.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
      return e;
    };
    expect(press(range, 'ArrowDown').defaultPrevented).toBe(true);
    expect(press(box, 'ArrowRight').defaultPrevented).toBe(true);
    expect(press(text, 'ArrowLeft').defaultPrevented).toBe(false);
    mode = 'aim';
    press(range, 'ArrowLeft');
    expect(out).toEqual([
      { t: 'Nav', dir: 'down' },
      { t: 'Nav', dir: 'right' },
      { t: 'AimStep', n: 1 },
    ]);
    detach();
  });
});
