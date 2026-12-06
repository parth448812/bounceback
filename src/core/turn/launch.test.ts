import { describe, expect, it } from 'vitest';
import { events, scenario, STRAIGHT_UP } from '../../../tests/support/index';
import { stateHash } from '../index';

describe('launching and firing (Tech Spec §4.5, §5.2)', () => {
  it('LCH-01 five balls launch on ticks 1, 7, 13, 19, 25', () => {
    const run = scenario({ balls: 5 });
    run.fire(STRAIGHT_UP);
    const launchTicks: number[] = [];
    for (let t = 1; t <= 40; t++) {
      run.tick();
      for (const e of events(run)) if (e.t === 'ballLaunched') launchTicks.push(t);
    }
    expect(launchTicks).toEqual([1, 7, 13, 19, 25]);
  });

  it('LCH-02 every ball launches with the normalized aim × 12', () => {
    const run = scenario({ balls: 3 });
    run.fire({ x: 3, y: -4 });
    expect(run.state.aimDir).toEqual({ x: 0.6, y: -0.8 });
    for (let t = 0; t < 20; t++) {
      run.tick();
      for (const e of events(run)) {
        if (e.t !== 'ballLaunched') continue;
        const b = run.state.balls.find((x) => x.id === e.ballId);
        expect(b).toMatchObject({ bonus: false, damageBonus: 0 });
        expect(b?.vx).toBeCloseTo(7.2, 12);
        expect(b?.vy).toBeCloseTo(-9.6, 12);
      }
    }
  });

  it('LCH-03 balls spawn at (launchX, 1188)', () => {
    const run = scenario({ launchX: 123 });
    run.fire(STRAIGHT_UP);
    run.tick();
    const b = run.state.balls[0];
    // One tick = two half-steps of 6 from the spawn point.
    expect(b).toMatchObject({ x: 123, y: 1176, alive: true });
  });

  it('AIM-03 an invalid fire returns INVALID_AIM and leaves the hash unchanged', () => {
    const run = scenario({ rows: ['. S3 . . . . + . .'] });
    const before = stateHash(run);
    expect(run.fire({ x: 1, y: 0 })).toEqual({ ok: false, error: 'INVALID_AIM' });
    expect(run.fire({ x: 0, y: 0 })).toEqual({ ok: false, error: 'INVALID_AIM' });
    expect(stateHash(run)).toBe(before);
    expect(run.state.phase).toBe('AIMING');
  });

  it('AIM-04 fire while RESOLVING returns WRONG_PHASE', () => {
    const run = scenario();
    expect(run.fire(STRAIGHT_UP)).toEqual({ ok: true, value: undefined });
    expect(run.state.phase).toBe('RESOLVING');
    expect(run.fire(STRAIGHT_UP)).toEqual({ ok: false, error: 'WRONG_PHASE' });
  });
});
