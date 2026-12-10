// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../../tests/support/fakes';
import { layout, worldToScreen } from '../../render/layout';
import type { InputMode, Intent } from '../intents';
import { GamepadDevice } from './gamepad';
import { KeysDevice } from './keys';
import { PointerDevice } from './pointer';

const L = layout({ w: 440, h: 956 }, { top: 0, right: 0, bottom: 0, left: 0 }, 'phone');

function pe(type: string, x: number, y: number, o: Partial<PointerEventInit> = {}): PointerEvent {
  return new PointerEvent(type, {
    pointerId: 1,
    pointerType: 'touch',
    clientX: x,
    clientY: y,
    bubbles: true,
    cancelable: true,
    ...o,
  });
}

describe('DOM wiring of the devices', () => {
  it('INP-08 a press on a [data-pointer-ignore] element (the coach card) starts no gesture', () => {
    const el = document.createElement('div');
    const card = document.createElement('div');
    card.setAttribute('data-pointer-ignore', '');
    const btn = document.createElement('button');
    card.append(btn);
    el.append(card);
    document.body.append(el);
    const out: Intent[] = [];
    const dev = new PointerDevice(
      {
        layout: () => L,
        mode: (): InputMode => 'aim',
        launchPoint: () => ({ x: 350, y: 988 }),
        trayHit: () => null,
        pieceAt: () => null,
      },
      (i) => out.push(i),
    );
    const detach = dev.attach(el);
    const a = worldToScreen(L, { x: 350, y: 500 });
    const down = pe('pointerdown', a.x, a.y);
    btn.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(false);
    btn.dispatchEvent(pe('pointerup', a.x, a.y));
    expect(out).toEqual([]);
    // Elsewhere it still aims.
    el.dispatchEvent(pe('pointerdown', a.x, a.y));
    expect(out.map((i) => i.t)).toEqual(['AimSet']);
    detach();
    el.remove();
  });

  it('INT-01 pointer.attach turns DOM pointer events into intents, and detaches', () => {
    const el = document.createElement('div');
    document.body.append(el);
    const out: Intent[] = [];
    const dev = new PointerDevice(
      {
        layout: () => L,
        mode: (): InputMode => 'aim',
        launchPoint: () => ({ x: 350, y: 988 }),
        trayHit: () => null,
        pieceAt: () => null,
      },
      (i) => out.push(i),
    );
    const detach = dev.attach(el);
    const a = worldToScreen(L, { x: 350, y: 500 });
    const b = worldToScreen(L, { x: 400, y: 300 });
    const down = pe('pointerdown', a.x, a.y);
    el.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    el.dispatchEvent(pe('pointermove', b.x, b.y));
    el.dispatchEvent(pe('pointermove', b.x, b.y, { pointerId: 2 })); // other finger: ignored
    el.dispatchEvent(pe('pointerup', b.x, b.y));
    expect(out.map((i) => i.t)).toEqual(['AimSet', 'AimSet', 'AimSet', 'Fire']);
    out.length = 0;
    el.dispatchEvent(pe('pointerdown', a.x, a.y, { pointerType: 'mouse', button: 2 }));
    el.dispatchEvent(pe('pointerdown', a.x, a.y));
    el.dispatchEvent(pe('pointercancel', a.x, a.y));
    expect(out.map((i) => i.t)).toEqual(['AimSet', 'AimCancel']);
    detach();
    out.length = 0;
    el.dispatchEvent(pe('pointerdown', a.x, a.y));
    expect(out).toEqual([]);
    dev.reset();
  });

  it('INT-04 keys.attach maps keydown/keyup, prevents defaults it owns, releases on blur', () => {
    const out: Intent[] = [];
    const clock = new FakeClock(0);
    const dev = new KeysDevice({ mode: (): InputMode => 'aim' }, (i) => out.push(i), clock);
    const detach = dev.attach(window);
    const kd = new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true });
    window.dispatchEvent(kd);
    expect(kd.defaultPrevented).toBe(true);
    const other = new KeyboardEvent('keydown', { key: 'q', cancelable: true });
    window.dispatchEvent(other);
    expect(other.defaultPrevented).toBe(false);
    window.dispatchEvent(new Event('blur'));
    expect(clock.pending()).toBe(0);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
    expect(out).toEqual([
      { t: 'AimStep', n: 1 },
      { t: 'AimStep', n: -1 },
    ]);
    detach();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(out).toHaveLength(2);
  });

  it('INP-15 keys typed into a text field stay in the field; Escape still goes Back', () => {
    const out: Intent[] = [];
    const dev = new KeysDevice(
      { mode: (): InputMode => 'menu' },
      (i) => out.push(i),
      new FakeClock(0),
    );
    const detach = dev.attach(window);
    const area = document.createElement('textarea');
    const input = document.createElement('input');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    document.body.append(area, input, editable);
    for (const el of [area, input, editable]) {
      for (const key of ['Backspace', ' ', 'Enter', 'ArrowLeft', 'ArrowDown']) {
        const e = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
        el.dispatchEvent(e);
        expect(e.defaultPrevented, key).toBe(false);
      }
    }
    expect(out).toEqual([]);
    const esc = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
    area.dispatchEvent(esc);
    expect(out).toEqual([{ t: 'Back' }]);
    // Outside a field the same keys are ours again.
    const bs = new KeyboardEvent('keydown', { key: 'Backspace', cancelable: true, bubbles: true });
    document.body.dispatchEvent(bs);
    expect(bs.defaultPrevented).toBe(true);
    detach();
    area.remove();
    input.remove();
    editable.remove();
  });

  it('INT-07 GamepadDevice.read returns the first connected pad', () => {
    const nav = {
      getGamepads: () => [
        null,
        { connected: true, buttons: [{ pressed: true }, { pressed: false }], axes: [0.5, -1] },
      ],
    } as unknown as Navigator;
    expect(GamepadDevice.read(nav)).toEqual({ buttons: [true, false], axes: [0.5, -1] });
    expect(GamepadDevice.read({ getGamepads: () => [] } as unknown as Navigator)).toBeNull();
    expect(GamepadDevice.read({} as Navigator)).toBeNull();
  });
});
