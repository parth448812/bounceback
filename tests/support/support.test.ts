import { describe, expect, it } from 'vitest';
import {
  __testing,
  dirFromDegrees,
  events,
  fireAndResolve,
  resolve,
  rowCodes,
  scenario,
  STRAIGHT_UP,
  ticksUntil,
} from './index';

describe('test utilities', () => {
  it('UTL-01 scenario places codes at their logical rows with row-major ids from 1', () => {
    const run = scenario({
      rows: ['. S5 . . . . + . .', 'S2 . . . . . . . .'],
      offRows: 1,
      balls: 3,
      launchX: 120,
    });
    const s = run.state;
    expect(s.offRows).toBe(1);
    expect(s.grid).toHaveLength((12 + 1) * 9);
    expect(rowCodes(run, -1)).toEqual(['.', 'S5', '.', '.', '.', '.', '+', '.', '.']);
    expect(rowCodes(run, 0)).toEqual(['S2', '.', '.', '.', '.', '.', '.', '.', '.']);
    const ids = s.grid.flatMap((c) => (c.kind === 'empty' ? [] : [c.id]));
    expect(ids).toEqual([1, 2, 3]);
    expect(s.nextEntityId).toBe(4);
    expect(s.ballCount).toBe(3);
    expect(s.launchX).toBe(120);
    expect(s.phase).toBe('AIMING');
    expect(s.turn).toBe(1);
  });

  it('UTL-01 scenario rejects bad rows', () => {
    expect(() => scenario({ rows: ['. . .'] })).toThrow(/9/);
    expect(() => scenario({ rows: ['. . . . . . Q . .'] })).toThrow();
  });

  it('UTL-02 fireAndResolve ends the turn; ticksUntil counts ticks', () => {
    const run = scenario();
    const ticks = fireAndResolve(run, STRAIGHT_UP);
    expect(ticks).toBeGreaterThan(100);
    expect(run.state.phase).toBe('AIMING');
    expect(run.state.turn).toBe(2);

    const r2 = scenario();
    r2.fire(STRAIGHT_UP);
    expect(ticksUntil(r2, (r) => r.state.turnTick >= 10)).toBe(10);
    expect(() => ticksUntil(r2, () => false, 5)).toThrow(/5 ticks/);
    expect(resolve(r2)).toBeGreaterThan(0);
  });

  it('UTL-02 fireAndResolve surfaces fire errors', () => {
    expect(() => fireAndResolve(scenario(), { x: 1, y: 0 })).toThrow(/INVALID_AIM/);
  });

  it('UTL-02 resetBalls restarts the turn with exactly the given balls in flight', () => {
    const run = scenario();
    __testing.resetBalls(run, [
      { x: 100, y: 500, vx: 0, vy: -12 },
      { x: 200, y: 500, vx: 0, vy: 12, bonus: true },
    ]);
    expect(run.state.phase).toBe('RESOLVING');
    expect(run.state.balls.filter((b) => b.alive).map((b) => [b.x, b.bonus])).toEqual([
      [100, false],
      [200, true],
    ]);
    expect(resolve(run)).toBeGreaterThan(0);
  });

  it('UTL-03 events() returns stable copies of drained events', () => {
    const run = scenario();
    fireAndResolve(run, dirFromDegrees(90));
    const evs = events(run);
    expect(evs[0]).toEqual({ t: 'ballLaunched', ballId: expect.any(Number) as number });
    expect(events(run)).toEqual([]);
  });
});
