import { describe, expect, it } from 'vitest';
import {
  __testing,
  events,
  fireAndResolve,
  scenario,
  STRAIGHT_UP,
} from '../../../tests/support/index';
import type { GameEvent } from '../index';

const E = '. . . . . . . . .';
const rows = (spec: Record<number, string>, n = 12): string[] =>
  Array.from({ length: n }, (_, i) => spec[i] ?? E);
const of = <T extends GameEvent['t']>(evs: GameEvent[], t: T) =>
  evs.filter((e): e is Extract<GameEvent, { t: T }> => e.t === t);

describe('blocks and pickups (GDD §6)', () => {
  it('BLK-01 an S5 hit → hp 4 and blockHit{hpAfter:4}', () => {
    const run = scenario({ rows: rows({ 2: '. . . S5 . . . . .' }) });
    fireAndResolve(run, STRAIGHT_UP);
    expect(of(events(run), 'blockHit')).toEqual([
      { t: 'blockHit', blockId: 1, hpAfter: 4, by: 'ball' },
    ]);
    const cell = run.state.grid[3 * 9 + 3];
    expect(cell?.kind === 'block' && cell.hp).toBe(4);
    expect(run.state.stats).toMatchObject({ damageDealt: 1, blocksDestroyed: 0 });
  });

  it('PU-01 a ring triggers once and is removed; a second ball passes freely', () => {
    const run = scenario({ balls: 2, rows: rows({ 5: '. . . + . . . . .' }) });
    fireAndResolve(run, STRAIGHT_UP);
    expect(of(events(run), 'pickupCollected')).toEqual([
      { t: 'pickupCollected', pickupId: 1, type: 'ring', auto: false },
    ]);
    expect(run.state.grid[6 * 9 + 3]?.kind).toBe('empty'); // advanced one row after the turn
    expect(run.state.ballCount).toBe(3);
  });

  it('PU-06 off-board pickups never trigger', () => {
    const run = scenario({ offRows: 1, rows: ['+ + + + + + + . .'] });
    fireAndResolve(run, STRAIGHT_UP);
    expect(of(events(run), 'pickupCollected')).toEqual([]);
    expect(run.state.ballCount).toBe(1);
  });

  it('PU-07 distance exactly 40 → no trigger; 39.999 → trigger', () => {
    const ringAt = rows({ 5: '. . . + . . . . .' });
    const exact = scenario({ rows: ringAt });
    __testing.placeBall(exact, { x: 390, y: 556, vx: 0, vy: -12 });
    exact.tick();
    expect(of(events(exact), 'pickupCollected')).toEqual([]);

    const inside = scenario({ rows: ringAt });
    __testing.placeBall(inside, { x: 389.999, y: 556, vx: 0, vy: -12 });
    inside.tick();
    expect(of(events(inside), 'pickupCollected')).toHaveLength(1);
    expect(inside.state.ballsGainedThisTurn).toBe(1);
  });
});
