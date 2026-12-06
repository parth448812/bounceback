import { describe, expect, it } from 'vitest';
import { AIM_TABLE } from '../../core/index';
import { FakeClock, FakeGamepad } from '../../../tests/support/fakes';
import type { InputMode, Intent } from '../intents';
import { GamepadDevice, PAD } from './gamepad';

function setup(mode: InputMode = 'aim') {
  const out: Intent[] = [];
  const clock = new FakeClock(0);
  let m = mode;
  const dev = new GamepadDevice({ mode: () => m }, (i) => out.push(i), clock);
  const pad = new FakeGamepad();
  return {
    dev,
    out,
    pad,
    clock,
    setMode: (x: InputMode) => {
      m = x;
    },
  };
}

describe('gamepad device (GDD §10.3)', () => {
  it('INT-07 A = Fire in aim mode, Place in place mode (edge-triggered)', () => {
    const s = setup();
    s.dev.poll(s.pad.press(PAD.A).snapshot());
    s.dev.poll(s.pad.snapshot()); // still held → nothing
    s.dev.poll(s.pad.release(PAD.A).snapshot());
    s.setMode('place');
    s.dev.poll(s.pad.press(PAD.A).snapshot());
    expect(s.out).toEqual([{ t: 'Fire' }, { t: 'Place' }]);
  });

  it('INT-07 X = PlaceMode; Y = Rotate (place mode) / Ability (aim mode)', () => {
    const s = setup();
    s.dev.poll(s.pad.press(PAD.X).snapshot());
    s.dev.poll(s.pad.release(PAD.X).press(PAD.Y).snapshot());
    s.dev.poll(s.pad.release(PAD.Y).snapshot());
    s.setMode('place');
    s.dev.poll(s.pad.press(PAD.Y).snapshot());
    expect(s.out).toEqual([{ t: 'PlaceMode', on: true }, { t: 'Ability' }, { t: 'Rotate' }]);
  });

  it('INT-07 left stick → AimSet snapped to the nearest AIM_TABLE entry', () => {
    const s = setup();
    s.dev.poll(s.pad.stick(0, -1).snapshot());
    expect(s.out).toEqual([{ t: 'AimSet', dir: AIM_TABLE[164] }]);
    s.dev.poll(s.pad.stick(0.001, -1).snapshot()); // same entry → no repeat
    expect(s.out).toHaveLength(1);
    s.dev.poll(s.pad.stick(1, 0.3).snapshot()); // below the horizon → clamps to entry 0
    expect(s.out.at(-1)).toEqual({ t: 'AimSet', dir: AIM_TABLE[0] });
    s.dev.poll(s.pad.stick(-0.7071, -0.7071).snapshot()); // 135°
    expect(s.out.at(-1)).toEqual({ t: 'AimSet', dir: AIM_TABLE[254] });
    s.dev.poll(s.pad.stick(0.1, 0.1).snapshot()); // dead zone
    expect(s.out).toHaveLength(3);
  });

  it('INT-07 bumpers fine-tune; d-pad moves the cursor in place mode; Start pauses', () => {
    const s = setup();
    s.dev.poll(s.pad.press(PAD.LB).snapshot());
    s.dev.poll(s.pad.release(PAD.LB).press(PAD.RB).snapshot());
    s.dev.poll(s.pad.release(PAD.RB).press(PAD.START).snapshot());
    s.dev.poll(s.pad.release(PAD.START).snapshot());
    s.setMode('place');
    s.dev.poll(s.pad.press(PAD.DOWN).snapshot());
    s.dev.poll(s.pad.release(PAD.DOWN).press(PAD.B).snapshot());
    expect(s.out).toEqual([
      { t: 'AimStep', n: 1 },
      { t: 'AimStep', n: -1 },
      { t: 'Pause' },
      { t: 'CursorMove', dx: 0, dy: 1 },
      { t: 'Back' },
    ]);
  });

  it('INT-07 resolving: RT toggles Turbo; B held 500 ms recalls', () => {
    const s = setup('resolving');
    s.dev.poll(s.pad.press(PAD.RT).snapshot());
    s.dev.poll(s.pad.release(PAD.RT).press(PAD.B).snapshot());
    s.clock.advance(499);
    s.dev.poll(s.pad.release(PAD.B).snapshot());
    s.clock.advance(600);
    expect(s.out).toEqual([{ t: 'Turbo' }]);
    s.dev.poll(s.pad.press(PAD.B).snapshot());
    s.clock.advance(500);
    expect(s.out).toEqual([{ t: 'Turbo' }, { t: 'Recall' }]);
  });

  it('INT-07 menus: d-pad → Nav, A → Select, B → Back; no pad → nothing', () => {
    const s = setup('menu');
    s.dev.poll(null);
    s.dev.poll(s.pad.press(PAD.UP).snapshot());
    s.dev.poll(s.pad.release(PAD.UP).press(PAD.A).snapshot());
    s.dev.poll(s.pad.release(PAD.A).press(PAD.B).snapshot());
    expect(s.out).toEqual([{ t: 'Nav', dir: 'up' }, { t: 'Select' }, { t: 'Back' }]);
  });
});
