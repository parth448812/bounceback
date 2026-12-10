import { describe, expect, it } from 'vitest';
import { createRun } from '../src/core/index';
import { botMove, playMove } from './bot';

describe('bot v1 (Roadmap M4)', () => {
  it('BAL-01 bot v1 is deterministic and plays legal moves, placing pieces when asked', () => {
    const play = () => {
      const run = createRun({ mode: { kind: 'endless' }, seed: 11, ability: 'powerShot' });
      const moves = [];
      for (let t = 0; t < 6 && run.state.phase === 'AIMING'; t++) {
        const m = botMove(run, { forcePlacement: true, aims: [40, 120, 164, 200, 290] });
        expect(m.placement).not.toBeNull();
        playMove(run, m);
        moves.push(m);
      }
      return { moves, turn: run.state.turn, phase: run.state.phase };
    };
    const a = play();
    expect(a).toEqual(play());
    expect(a.phase).toBe('AIMING');
    expect(a.turn).toBe(7);
  });

  it('BAL-01 bot v1 uses a charged ability', () => {
    const run = createRun({ mode: { kind: 'endless' }, seed: 2, ability: 'powerShot' });
    run.state.meter.charge = 10 * run.state.ballCount;
    run.state.meterFullEmitted = true; // as when the meter filled in play
    expect(botMove(run, { aims: [164] }).ability).toBe(true);
    expect(botMove(run, { aims: [164], useAbility: false }).ability).toBe(false);
  });
});

describe('balance runner (BAL-01)', () => {
  it('BAL-01 percentile and a capped survival run', async () => {
    const { percentile, survival } = await import('./balance');
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.5)).toBe(5);
    expect(percentile([3, 1], 0.05)).toBe(3);
    expect(Number.isNaN(percentile([], 0.5))).toBe(true);
    expect(survival(5, 4)).toBe(4);
  });
});
