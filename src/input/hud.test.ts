import { describe, expect, it, vi } from 'vitest';
import { __testing, scenario } from '../../tests/support/index';
import type { Intent } from './intents';
import { AimController } from './aim';
import { GameInput } from './hud';
import { PlacementController } from './placement';

function setup() {
  const run = scenario({ balls: 3 });
  __testing.setQueue(run, ['bumper', 'mirror']);
  const aim = new AimController();
  const placement = new PlacementController(() => run);
  const pause = vi.fn();
  const input = new GameInput(() => run, aim, placement, { pause });
  return { run, aim, placement, pause, input };
}

describe('game intent router (Tech Spec §7.3)', () => {
  it('INP-05 during RESOLVING only Turbo, Recall and Pause act', () => {
    const s = setup();
    s.input.handle({ t: 'Fire' });
    expect(s.run.state.phase).toBe('RESOLVING');
    const ignored: Intent[] = [
      { t: 'AimSet', dir: { x: 1, y: -1 } },
      { t: 'AimStep', n: 5 },
      { t: 'Fire' },
      { t: 'PlaceMode', on: true },
      { t: 'CursorMove', dx: 1, dy: 0 },
      { t: 'Place' },
      { t: 'Rotate' },
      { t: 'TakeBack' },
      { t: 'Ability' },
    ];
    for (const i of ignored) expect(s.input.handle(i)).toBe(false);
    expect(s.aim.aimIndex).toBe(164);
    expect(s.placement.state).toBe('IDLE');

    expect(s.input.handle({ t: 'Turbo' })).toBe(true);
    expect(s.run.state.turbo).toBe(true);
    s.input.handle({ t: 'Turbo' });
    expect(s.run.state.turbo).toBe(false);
    s.input.handle({ t: 'Pause' });
    s.input.handle({ t: 'Back' });
    expect(s.pause).toHaveBeenCalledTimes(2);
    __testing.setTurnTick(s.run, 240);
    s.input.handle({ t: 'Recall' });
    expect(s.run.state.phase).toBe('AIMING');
  });

  it('INP-05 in AIMING: Fire fires and leaves place mode; Back leaves place mode before pausing', () => {
    const s = setup();
    s.input.handle({ t: 'PlaceMode', on: true });
    s.input.handle({ t: 'CursorTo', cell: { row: 4, col: 4 } });
    s.input.handle({ t: 'Back' });
    expect(s.placement.state).toBe('IDLE');
    expect(s.pause).not.toHaveBeenCalled();
    s.input.handle({ t: 'Back' });
    expect(s.pause).toHaveBeenCalledTimes(1);
    s.input.handle({ t: 'PlaceMode', on: true });
    s.input.handle({ t: 'Place' });
    s.input.handle({ t: 'PlaceMode', on: true });
    s.input.handle({ t: 'Fire' });
    expect(s.run.state.phase).toBe('RESOLVING');
    expect(s.placement.state).toBe('IDLE');
    expect(s.run.state.pieces.queue[0]).toBe('mirror');
    expect(s.input.mode()).toBe('resolving');
  });

  it('INP-05 mode() reports aim/place/resolving', () => {
    const s = setup();
    expect(s.input.mode()).toBe('aim');
    s.input.handle({ t: 'PlaceMode', on: true });
    expect(s.input.mode()).toBe('place');
  });

  it('ABL-02 the Ability intent activates the equipped ability only when charged and aiming', () => {
    const s = setup();
    expect(s.input.handle({ t: 'Ability' })).toBe(false);
    s.run.state.meter.charge = 60;
    expect(s.input.handle({ t: 'Ability' })).toBe(true);
    expect(s.run.state.pendingAbility).toBe('powerShot');
    expect(s.input.handle({ t: 'Ability' })).toBe(false); // already armed
  });
});
