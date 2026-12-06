import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../../tests/support/fakes';
import type { InputMode, Intent } from '../intents';
import { KeysDevice } from './keys';

function setup(mode: InputMode = 'aim') {
  const out: Intent[] = [];
  const clock = new FakeClock(1000);
  const ctx = { mode: (): InputMode => mode };
  const dev = new KeysDevice(ctx, (i) => out.push(i), clock);
  return {
    dev,
    out,
    clock,
    setMode: (m: InputMode) => {
      mode = m;
    },
  };
}

describe('keys device (Tech Spec §7.3)', () => {
  it('INT-04 ArrowLeft/Right → AimStep(+1/−1)', () => {
    const { dev, out } = setup();
    expect(dev.keyDown('ArrowLeft')).toBe(true);
    dev.keyUp('ArrowLeft');
    dev.keyDown('ArrowRight');
    dev.keyUp('ArrowRight');
    expect(out).toEqual([
      { t: 'AimStep', n: 1 },
      { t: 'AimStep', n: -1 },
    ]);
  });

  it('INT-04 hold: first repeat at 400 ms, then every 60 ms; step 6 once held > 400 ms', () => {
    const { dev, out, clock } = setup();
    dev.keyDown('ArrowLeft');
    clock.advance(399);
    expect(out).toEqual([{ t: 'AimStep', n: 1 }]);
    clock.advance(1); // 400 ms
    expect(out).toEqual([
      { t: 'AimStep', n: 1 },
      { t: 'AimStep', n: 1 },
    ]);
    clock.advance(59);
    expect(out).toHaveLength(2);
    clock.advance(1); // 460 ms
    expect(out.at(-1)).toEqual({ t: 'AimStep', n: 6 });
    clock.advance(120); // 520, 580
    expect(out).toHaveLength(5);
    expect(out.at(-1)).toEqual({ t: 'AimStep', n: 6 });
    dev.keyUp('ArrowLeft');
    clock.advance(1000);
    expect(out).toHaveLength(5);
    expect(clock.pending()).toBe(0);
  });

  it('INT-04 browser auto-repeat keydowns are ignored', () => {
    const { dev, out } = setup();
    dev.keyDown('ArrowRight');
    expect(dev.keyDown('ArrowRight', true)).toBe(true);
    expect(out).toEqual([{ t: 'AimStep', n: -1 }]);
  });

  it('INT-05 Enter in aim mode → Fire; in place mode → Place; ArrowUp → PlaceMode(on); Escape → Back', () => {
    const s = setup();
    s.dev.keyDown('Enter');
    s.dev.keyDown('ArrowUp');
    s.dev.keyDown('Escape');
    s.setMode('place');
    s.dev.keyDown('Enter');
    s.dev.keyDown('Escape');
    expect(s.out).toEqual([
      { t: 'Fire' },
      { t: 'PlaceMode', on: true },
      { t: 'Back' },
      { t: 'Place' },
      { t: 'Back' },
    ]);
  });

  it('INT-05 place mode: arrows move the cursor', () => {
    const s = setup('place');
    for (const k of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      s.dev.keyDown(k);
      s.dev.keyUp(k);
    }
    expect(s.out).toEqual([
      { t: 'CursorMove', dx: 0, dy: -1 },
      { t: 'CursorMove', dx: 0, dy: 1 },
      { t: 'CursorMove', dx: -1, dy: 0 },
      { t: 'CursorMove', dx: 1, dy: 0 },
    ]);
  });

  it('INT-06 resolving: Enter → Turbo; ArrowDown held 500 ms → Recall; released earlier → nothing', () => {
    const s = setup('resolving');
    s.dev.keyDown('Enter');
    expect(s.out).toEqual([{ t: 'Turbo' }]);
    s.dev.keyDown('ArrowDown');
    s.clock.advance(499);
    s.dev.keyUp('ArrowDown');
    s.clock.advance(1000);
    expect(s.out).toEqual([{ t: 'Turbo' }]);
    s.dev.keyDown('ArrowDown');
    s.clock.advance(500);
    expect(s.out).toEqual([{ t: 'Turbo' }, { t: 'Recall' }]);
    s.dev.keyDown('Escape');
    expect(s.out.at(-1)).toEqual({ t: 'Pause' });
  });

  it('INT-05 menus: arrows → Nav, Enter → Select, Escape → Back; unknown keys are not handled', () => {
    const s = setup('menu');
    s.dev.keyDown('ArrowDown');
    s.dev.keyUp('ArrowDown');
    s.dev.keyDown('ArrowLeft');
    s.dev.keyUp('ArrowLeft');
    s.dev.keyDown('Enter');
    s.dev.keyDown('Escape');
    expect(s.dev.keyDown('q')).toBe(false);
    expect(s.out).toEqual([
      { t: 'Nav', dir: 'down' },
      { t: 'Nav', dir: 'left' },
      { t: 'Select' },
      { t: 'Back' },
    ]);
  });
});
