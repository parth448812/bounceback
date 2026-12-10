import { describe, expect, it } from 'vitest';
import { restoreRun } from '../core/index';
import { levelById } from '../content/levels/index';
import { PERF_BALLS, perfBoardSnapshot, perfTickRun } from './perfBoard';

describe('PRF-04 board (QA-T5-03)', () => {
  it('PRF-05 the dev/E2E `?board=prf04` snapshot restores as an Endless run aiming 300 balls at a full board', () => {
    const snap = perfBoardSnapshot();
    const run = restoreRun(snap, levelById);
    const s = run.state;
    expect(s.phase).toBe('AIMING');
    expect(s.ballCount).toBe(PERF_BALLS);
    expect(s.grid.filter((c) => c.kind === 'block')).toHaveLength(70);
    expect(s.grid.filter((c) => c.kind === 'piece')).toHaveLength(9);
    expect(run.config.mode.kind).toBe('endless');
    // The same board every time (repeatable on the iPhone).
    expect(perfBoardSnapshot().hash).toBe(snap.hash);
  });

  it('PRF-05 perfTickRun is the PRF-01 fixture: 300 balls in flight over 70 blocks and 9 pieces', () => {
    const { run, reset, step } = perfTickRun();
    reset();
    step();
    expect(run.state.balls.filter((b) => b.alive)).toHaveLength(PERF_BALLS);
    expect(run.state.grid.filter((c) => c.kind === 'block')).toHaveLength(70);
    expect(run.state.grid.filter((c) => c.kind === 'piece')).toHaveLength(9);
  });
});
