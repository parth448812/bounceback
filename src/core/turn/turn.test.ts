import { describe, expect, it } from 'vitest';
import {
  __testing,
  dirFromDegrees,
  events,
  fireAndResolve,
  rowCodes,
  scenario,
  STRAIGHT_UP,
  ticksUntil,
} from '../../../tests/support/index';
import { SnapshotError, createRun, type GameEvent } from '../index';

const E = '. . . . . . . . .';
const rows = (spec: Record<number, string>, n = 12): string[] =>
  Array.from({ length: n }, (_, i) => spec[i] ?? E);
const of = <T extends GameEvent['t']>(evs: GameEvent[], t: T) =>
  evs.filter((e): e is Extract<GameEvent, { t: T }> => e.t === t);

describe('turn engine (Tech Spec §5)', () => {
  it('TRN-01 AIMING → RESOLVING → AIMING; turn 1 → 2; one turnEnded', () => {
    const run = scenario();
    expect(run.state.phase).toBe('AIMING');
    run.fire(STRAIGHT_UP);
    expect(run.state.phase).toBe('RESOLVING');
    while (run.state.phase === 'RESOLVING') run.tick();
    expect(run.state.phase).toBe('AIMING');
    expect(run.state.turn).toBe(2);
    const evs = events(run);
    expect(of(evs, 'turnEnded')).toEqual([{ t: 'turnEnded', turn: 1, recalled: false }]);
    expect(evs.slice(-3).map((e) => e.t)).toEqual(['turnEnded', 'rowsAdvanced', 'rowSpawned']);
    expect(of(evs, 'rowSpawned')[0]).toEqual({ t: 'rowSpawned', turn: 2 });
    run.tick(); // no-op outside RESOLVING
    expect(run.state.turn).toBe(2);
  });

  it('TRN-03 every entity moves down one row; Endless fills row 1 and leaves row 0 empty', () => {
    const run = scenario({ rows: rows({ 1: '. S5 . . . . . . .', 3: '. . . . . + . . .' }) });
    fireAndResolve(run, STRAIGHT_UP);
    expect(rowCodes(run, 2)).toEqual(['.', 'S5', '.', '.', '.', '.', '.', '.', '.']);
    expect(rowCodes(run, 4)).toEqual(['.', '.', '.', '.', '.', '+', '.', '.', '.']);
    const cell = run.state.grid[2 * 9 + 1];
    expect(cell?.kind === 'block' && cell.id).toBe(1);
    expect(rowCodes(run, 0)).toEqual(E.split(' '));
    const row1 = rowCodes(run, 1);
    expect(row1.filter((c) => c.startsWith('S')).length).toBeGreaterThanOrEqual(2);
    expect(row1.filter((c) => c === '+')).toHaveLength(1);
    expect(row1.filter((c) => c.startsWith('S')).every((c) => c === 'S2' || c === 'S4')).toBe(true);
  });

  it('TRN-03 an S5 already in row 11 (hand-built) still loses on advance', () => {
    const run = scenario({ rows: rows({ 11: 'S5 . . . . . . . .' }) });
    fireAndResolve(run, STRAIGHT_UP);
    expect(run.state.loseReason).toBe('crushed');
  });

  it('TRN-03 row 11 is empty after every END_TURN of an Endless run', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const run = createRun({ mode: { kind: 'endless' }, seed, ability: 'powerShot' });
      while (run.state.phase === 'AIMING') {
        expect(rowCodes(run, 11)).toEqual(E.split(' '));
        fireAndResolve(run, STRAIGHT_UP);
      }
      expect(run.state.phase).toBe('LOST');
    }
  });

  it('TRN-03 an Endless run starts with its first row at row 1 and row 0 empty', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const run = createRun({ mode: { kind: 'endless' }, seed, ability: 'powerShot' });
      expect(rowCodes(run, 0)).toEqual(E.split(' '));
      expect(rowCodes(run, 1).filter((c) => c.startsWith('S')).length).toBeGreaterThanOrEqual(2);
    }
  });

  it('TRN-03 Levels advance without spawning', () => {
    const run = scenario({ mode: 'level', rows: rows({ 0: '. S5 . . . . . . .' }) });
    fireAndResolve(run, STRAIGHT_UP);
    expect(rowCodes(run, 0)).toEqual(E.split(' '));
    expect(rowCodes(run, 1)).toEqual(['.', 'S5', '.', '.', '.', '.', '.', '.', '.']);
    expect(of(events(run), 'rowSpawned')).toEqual([]);
  });

  it('TRN-03 hidden rows scroll in: offRows shrinks by one per advance', () => {
    const run = scenario({
      mode: 'level',
      offRows: 2,
      rows: ['S1 . . . . . . . .', '. S2 . . . . . . .'],
    });
    fireAndResolve(run, STRAIGHT_UP);
    expect(run.state.offRows).toBe(1);
    expect(run.state.grid).toHaveLength(13 * 9);
    expect(rowCodes(run, -1)).toEqual(['S1', '.', '.', '.', '.', '.', '.', '.', '.']);
    expect(rowCodes(run, 0)).toEqual(['.', 'S2', '.', '.', '.', '.', '.', '.', '.']);
  });

  it('TRN-04 an S5 in row 10 that survives the turn reaches the bottom row → LOST crushed', () => {
    const run = scenario({ rows: rows({ 10: 'S5 . . . . . . . .' }) });
    fireAndResolve(run, STRAIGHT_UP);
    expect(run.state.phase).toBe('LOST');
    expect(run.state.loseReason).toBe('crushed');
    const evs = events(run);
    expect(of(evs, 'lost')).toEqual([{ t: 'lost', turn: 1, reason: 'crushed' }]);
    expect(of(evs, 'turnEnded')).toEqual([]);
    expect(run.fire(STRAIGHT_UP)).toEqual({ ok: false, error: 'WRONG_PHASE' });
  });

  it('TRN-12 pieces advancing into row 11 are removed silently', () => {
    const run = scenario({
      rows: rows({ 9: '. PM/ . . . . . . .', 10: 'PB . . . . . PM\\ . .' }),
    });
    fireAndResolve(run, STRAIGHT_UP);
    expect(run.state.phase).toBe('AIMING');
    expect(rowCodes(run, 10)).toEqual(['.', 'PM/', '.', '.', '.', '.', '.', '.', '.']);
    expect(rowCodes(run, 11)).toEqual(E.split(' '));
    const evs = events(run);
    expect(evs.map((e) => e.t)).toEqual([
      'ballLaunched',
      'ballBounced',
      'ballLanded',
      'turnEnded',
      'rowsAdvanced',
      'rowSpawned',
    ]);
  });

  it('TRN-06 a ring advancing into row 11 is auto-collected (+1 ball next turn)', () => {
    const run = scenario({ rows: rows({ 10: '+ . . . . . . . .' }) });
    fireAndResolve(run, STRAIGHT_UP);
    expect(run.state.ballCount).toBe(2);
    expect(rowCodes(run, 11)).toEqual(E.split(' '));
    expect(of(events(run), 'pickupCollected')).toEqual([
      { t: 'pickupCollected', pickupId: 1, type: 'ring', auto: true },
    ]);
  });

  it('TRN-07 a ring collected mid-turn does not change the balls fired this turn', () => {
    const run = scenario({ balls: 2, rows: rows({ 5: '. . . + . . . . .' }) });
    fireAndResolve(run, STRAIGHT_UP);
    const evs = events(run);
    expect(of(evs, 'ballLaunched')).toHaveLength(2);
    expect(of(evs, 'pickupCollected')).toHaveLength(1);
    expect(run.state.ballCount).toBe(3);
    expect(run.state.ballsGainedThisTurn).toBe(0);
  });

  it('TRN-08 launchX = nextLaunchX; unchanged after a full recall with no landing', () => {
    const run = scenario();
    fireAndResolve(run, dirFromDegrees(60));
    const landed = of(events(run), 'ballLanded')[0];
    expect(landed?.setsLaunch).toBe(true);
    expect(run.state.launchX).toBe(landed?.x);
    expect(run.state.launchX).not.toBe(350);

    const r2 = scenario({ launchX: 222 });
    r2.fire(dirFromDegrees(60));
    r2.tick();
    __testing.setTurnTick(r2, 240);
    expect(r2.recall()).toEqual({ ok: true, value: undefined });
    expect(r2.state.launchX).toBe(222);
    expect(r2.state.nextLaunchX).toBeNull();
  });

  it('TRN-09 turbo resets after END_TURN', () => {
    const run = scenario();
    run.fire(STRAIGHT_UP);
    run.setTurbo(true);
    expect(run.state.turbo).toBe(true);
    while (run.state.phase === 'RESOLVING') run.tick();
    expect(run.state.turbo).toBe(false);
    run.setTurbo(true); // ignored outside RESOLVING
    expect(run.state.turbo).toBe(false);
  });

  it('TRN-10 snapshot() while RESOLVING throws WRONG_PHASE', () => {
    const run = scenario();
    run.fire(STRAIGHT_UP);
    expect(() => run.snapshot()).toThrow(SnapshotError);
    try {
      run.snapshot();
    } catch (e) {
      expect((e as SnapshotError).code).toBe('WRONG_PHASE');
    }
  });

  it('TRN-01 per-turn fields reset at END_TURN', () => {
    const run = scenario({ balls: 3 });
    run.fire(dirFromDegrees(45));
    ticksUntil(run, (r) => r.state.phase !== 'RESOLVING');
    const s = run.state;
    expect([s.turnTick, s.ballsToLaunch, s.launchCooldown, s.aimDir, s.nextLaunchX]).toEqual([
      0,
      0,
      0,
      null,
      null,
    ]);
    expect(s.balls.every((b) => !b.alive)).toBe(true);
  });
});
