import { describe, expect, it } from 'vitest';
import { __testing, events, scenario, STRAIGHT_UP, ticksUntil } from '../../../tests/support/index';
import { AIM_TABLE, stateHash, type Run } from '../index';

describe('speed controls (GDD §5.2)', () => {
  it('SPD-01 auto speed: 1 at tick 359, 2 at 360 and 959, 3 at 960', () => {
    const run = scenario();
    expect(run.speedMultiplier()).toBe(1);
    run.fire(STRAIGHT_UP);
    const at = (t: number) => {
      __testing.setTurnTick(run, t);
      return run.speedMultiplier();
    };
    expect([at(0), at(359), at(360), at(959), at(960), at(5000)]).toEqual([1, 1, 2, 2, 3, 3]);
  });

  it('SPD-02 turbo → 4; off → back to auto', () => {
    const run = scenario();
    run.fire(STRAIGHT_UP);
    __testing.setTurnTick(run, 400);
    run.setTurbo(true);
    expect(run.speedMultiplier()).toBe(4);
    run.setTurbo(false);
    expect(run.speedMultiplier()).toBe(2);
  });

  it('SPD-03 the same inputs at 1× and at forced 4× give identical per-turn hashes', () => {
    const aims = [164, 40, 300, 100, 200, 10, 250, 164, 77, 311];
    const play = (turbo: boolean): string[] => {
      const run = scenario({ seed: 9, balls: 4, rows: ['S1 S2 . S3 . + S1 . .'] });
      const hashes: string[] = [];
      for (const i of aims) {
        if (run.state.phase !== 'AIMING') break;
        run.fire(AIM_TABLE[i] ?? STRAIGHT_UP);
        if (turbo) run.setTurbo(true);
        // A frame runs `speedMultiplier()` ticks, like the app loop at 1/120 s per frame.
        const resolving = (): boolean => run.state.phase === 'RESOLVING';
        while (resolving()) {
          const n = run.speedMultiplier();
          for (let k = 0; k < n && resolving(); k++) run.tick();
        }
        hashes.push(stateHash(run));
      }
      return hashes;
    };
    const slow = play(false);
    expect(slow.length).toBeGreaterThan(3);
    expect(play(true)).toEqual(slow);
  });

  it('SPD-04 recall at tick 239 → NOT_AVAILABLE; at 240 → ok with turnEnded{recalled:true}', () => {
    const run = scenario({ balls: 50 });
    expect(run.recall()).toEqual({ ok: false, error: 'NOT_AVAILABLE' });
    run.fire(STRAIGHT_UP);
    ticksUntil(run, (r) => r.state.turnTick >= 239);
    expect(run.recall()).toEqual({ ok: false, error: 'NOT_AVAILABLE' });
    run.tick();
    expect(run.state.turnTick).toBe(240);
    expect(run.recall()).toEqual({ ok: true, value: undefined });
    expect(run.state.balls.every((b) => !b.alive)).toBe(true);
    const ended = events(run).filter((e) => e.t === 'turnEnded');
    expect(ended).toEqual([{ t: 'turnEnded', turn: 1, recalled: true }]);
    expect(run.state.phase).toBe('AIMING');
  });

  it('SPD-05 rings collected before a recall still count', () => {
    const run: Run = scenario({
      rows: [
        '. . . . . . . . .',
        '. . . . . . . . .',
        '. . . . . . . . .',
        '. . . . . . . . .',
        '. . . . . . . . .',
        '. . . + . . . . .',
      ],
    });
    run.fire(STRAIGHT_UP);
    ticksUntil(run, (r) => r.state.ballsGainedThisTurn === 1, 100);
    __testing.setTurnTick(run, 240);
    expect(run.recall().ok).toBe(true);
    expect(run.state.ballCount).toBe(2);
  });

  it('SPD-06 setTurnTick(10 799) → the next tick auto-recalls', () => {
    const run = scenario({ balls: 3 });
    run.fire(STRAIGHT_UP);
    run.tick();
    __testing.setTurnTick(run, 10_799);
    run.tick();
    expect(run.state.phase).toBe('AIMING');
    expect(events(run).filter((e) => e.t === 'turnEnded')).toEqual([
      { t: 'turnEnded', turn: 1, recalled: true },
    ]);
  });
});
