// Target Core levels: Core sink/lose, level runs, off-board rows, level queues, level snapshots
// (GDD §6.3, §9.2; Test Plan §4.6, §4.8, §4.11, §4.14).
import { describe, expect, it } from 'vitest';
import {
  __testing,
  events,
  scenario,
  STRAIGHT_UP,
  type ScenarioOpts,
} from '../../../tests/support/index';
import { parseLevel } from '../board/level';
import {
  createRun,
  restoreRun,
  stateHash,
  SnapshotError,
  type Cell,
  type GameEvent,
  type LevelDef,
  type Run,
} from '../index';

const E = '. . . . . . . . .';
const split = (s: string): string[] => s.trim().split(/\s+/);
const rows = (spec: Record<number, string>, n = 12): string[] =>
  Array.from({ length: n }, (_, i) => spec[i] ?? E);
const of = <T extends GameEvent['t']>(evs: GameEvent[], t: T) =>
  evs.filter((e): e is Extract<GameEvent, { t: T }> => e.t === t);
const cell = (r: Run, row: number, col: number): Cell => {
  const c = r.state.grid[(row + r.state.offRows) * 9 + col];
  if (c === undefined) throw new Error('out of range');
  return c;
};
const level = (spec: Record<number, string>, o: ScenarioOpts = {}): Run =>
  scenario({ rows: rows(spec, 12 + (o.offRows ?? 0)), mode: 'level', ...o });

function playTurn(run: Run, dir = STRAIGHT_UP): GameEvent[] {
  const r = run.fire(dir);
  if (!r.ok) throw new Error(r.error);
  const all: GameEvent[] = [];
  let n = 0;
  while (run.state.phase === 'RESOLVING') {
    run.tick();
    if (++n > 20_000) throw new Error('turn did not end');
    all.push(...events(run));
  }
  all.push(...events(run));
  return all;
}

function levelDef(over: Partial<Record<keyof LevelDef, unknown>> = {}): LevelDef {
  return parseLevel({
    id: 7,
    seed: 11,
    balls: 2,
    rows: [split('. . . . . . . . K'), split('. . . S5 . . . . .')],
    pieces: ['PB', 'PM'],
    par3: 2,
    par2: 4,
    ...over,
  });
}

describe('the Core (RULE-CORE-01..05)', () => {
  it('COR-01 a ball entering the Core sinks it: balls removed, WON at once, no END_TURN', () => {
    const run = level({ 3: '. . . K . . . . .' }, { launchX: 350 });
    const evs = playTurn(run);
    expect(run.state.phase).toBe('WON');
    expect(run.state.turn).toBe(1);
    expect(run.state.balls.some((b) => b.alive)).toBe(false);
    const sunk = of(evs, 'coreSunk');
    expect(sunk).toHaveLength(1);
    expect(sunk[0]?.golden).toBe(false);
    expect(of(evs, 'won')).toEqual([{ t: 'won', turnsUsed: 1, stars: 3 }]);
    expect(of(evs, 'turnEnded')).toHaveLength(0);
    expect(of(evs, 'rowsAdvanced')).toHaveLength(0);
    // The Core is still in the grid (the renderer shows it sinking); nothing moved.
    expect(cell(run, 3, 3)).toMatchObject({ kind: 'core', golden: false });
    // The won event's order: coreSunk first, then won.
    expect(evs.findIndex((e) => e.t === 'coreSunk')).toBeLessThan(
      evs.findIndex((e) => e.t === 'won'),
    );
  });

  it('COR-01 the tick returns right after the sink (later balls in the same substep never move)', () => {
    const run = level({ 6: '. . . K . . . . .' }, { launchX: 350 });
    const a = __testing.placeBall(run, { x: 350, y: 700, vx: 0, vy: -12 });
    const b = __testing.placeBall(run, { x: 650, y: 700, vx: 0, vy: -12 });
    let n = 0;
    while (run.state.phase === 'RESOLVING' && n++ < 100) run.tick();
    expect(run.state.phase).toBe('WON');
    expect(a.alive || b.alive).toBe(false);
    // Ball b (higher id) never took the substep in which a sank the Core.
    expect(b.y).toBeGreaterThan(a.y);
  });

  it('COR-02 remaining unlaunched balls never launch after the sink', () => {
    const run = level({ 9: '. . . K . . . . .' }, { launchX: 350, balls: 6 });
    const evs = playTurn(run);
    expect(run.state.phase).toBe('WON');
    const launched = of(evs, 'ballLaunched').length;
    expect(launched).toBeGreaterThan(0);
    expect(launched).toBeLessThan(6);
    expect(run.state.ballsToLaunch).toBe(0);
    run.tick();
    expect(events(run)).toEqual([]);
  });

  it('COR-03 a bonus ball can sink the Core', () => {
    const run = level({ 2: '. . . . . . K . .' });
    __testing.placeBall(run, { x: 650, y: 600, vx: 0, vy: -12, bonus: true });
    let n = 0;
    while (run.state.phase === 'RESOLVING' && n++ < 200) run.tick();
    expect(run.state.phase).toBe('WON');
    expect(of(events(run), 'won')).toHaveLength(1);
  });

  it('COR-04 a Core advancing into row 11 loses with coreLost', () => {
    const run = level({ 10: '. . . . . . . . K' }, { launchX: 150 });
    const evs = playTurn(run);
    expect(run.state.phase).toBe('LOST');
    expect(run.state.loseReason).toBe('coreLost');
    expect(of(evs, 'lost')).toEqual([{ t: 'lost', turn: 1, reason: 'coreLost' }]);
  });

  it('COR-05 balls pass over the Core; one already inside triggers only after leaving and re-entering', () => {
    const run = level({ 5: '. . . . K . . . .' });
    const coreId = (cell(run, 5, 4) as { id: number }).id;
    const b = __testing.placeBall(run, { x: 450, y: 550, vx: 0, vy: -12 });
    b.insideTriggers.push(coreId);
    for (let i = 0; i < 5; i++) run.tick();
    expect(run.state.phase).toBe('RESOLVING');
    expect(b.vx).toBe(0);
    expect(b.vy).toBe(-12); // no collision
    let n = 0;
    while (run.state.phase === 'RESOLVING' && n++ < 400) run.tick();
    expect(run.state.phase).toBe('WON'); // came back down off the ceiling and re-entered
  });

  it('COR-06 bomb blasts, Shockwave and lasers leave the Core intact', () => {
    const bomb = level({ 3: '. . . B1 K . . . .' }, { launchX: 350 });
    playTurn(bomb);
    expect(cell(bomb, 4, 4)).toMatchObject({ kind: 'core' });

    const laser = level({ 6: '. . . LH . . . . K' }, { launchX: 350 });
    const evs = playTurn(laser);
    expect(of(evs, 'laserFired').length).toBeGreaterThan(0);
    expect(laser.state.phase).not.toBe('WON');
    expect(cell(laser, 7, 8)).toMatchObject({ kind: 'core' });

    const sw = level({ 7: '. S9 . . K . . X .' }, { ability: 'shockwave' });
    sw.state.meter.charge = 20;
    sw.state.meterFullEmitted = true;
    expect(sw.activateAbility().ok).toBe(true);
    expect(cell(sw, 7, 1).kind).toBe('empty');
    expect(cell(sw, 7, 7).kind).toBe('empty');
    expect(cell(sw, 7, 4)).toMatchObject({ kind: 'core' });
  });

  it('COR-07 a Core in an off-board row is inert, then sinkable once on-board', () => {
    const run = level({ 0: '. . . K . . . . .' }, { offRows: 1, launchX: 350 });
    playTurn(run);
    expect(run.state.phase).toBe('AIMING');
    expect(run.state.offRows).toBe(0);
    expect(cell(run, 0, 3)).toMatchObject({ kind: 'core' });
    playTurn(run);
    expect(run.state.phase).toBe('WON');
  });
});

describe('level turns (RULE-TURN-06, GDD §5.1)', () => {
  it('TRN-11 clearing every block in a level does not win', () => {
    const run = level({ 0: '. . . . . . . . K', 5: '. . . S1 . . . . .' }, { launchX: 350 });
    const evs = playTurn(run);
    expect(of(evs, 'blockDestroyed')).toHaveLength(1);
    expect(run.state.grid.some((c) => c.kind === 'block')).toBe(false);
    expect(run.state.phase).toBe('AIMING');
    expect(run.state.turn).toBe(2);
  });

  it('TRN-14 a crushed loss and a Core loss in the same advance report crushed', () => {
    const run = level({ 10: 'S50 . . . . . . . K' }, { launchX: 450 });
    const evs = playTurn(run);
    expect(run.state.phase).toBe('LOST');
    expect(of(evs, 'lost')).toEqual([{ t: 'lost', turn: 1, reason: 'crushed' }]);
  });
});

describe('level runs (RULE-LVL-01..04)', () => {
  it('LVL-01 createRun lays out a level: hidden rows, balls, launch point, turn 1', () => {
    const rowsDef = Array.from({ length: 8 }, (_, i) =>
      i === 0 ? split('. . . . K . . . .') : split(`. . . . . . . . S${i}`),
    );
    const def = levelDef({ rows: rowsDef, startRow: 4, balls: 5 });
    const run = createRun({ mode: { kind: 'level', level: def }, seed: 11, ability: 'powerShot' });
    const s = run.state;
    expect(s.offRows).toBe(3);
    expect(s.grid).toHaveLength(15 * 9);
    expect(cell(run, -3, 4)).toMatchObject({ kind: 'core' });
    expect(cell(run, 4, 8)).toMatchObject({ kind: 'block', hp: 7 });
    expect(cell(run, 5, 8).kind).toBe('empty');
    expect(s.ballCount).toBe(5);
    expect(s.launchX).toBe(450);
    expect(s.turn).toBe(1);
    expect(s.phase).toBe('AIMING');
    // Levels never spawn rows: after a turn the board just shifts (RULE-LVL-02).
    playTurn(run, { x: -0.6, y: -0.8 });
    expect(run.state.offRows).toBe(2);
    expect(cell(run, -2, 4)).toMatchObject({ kind: 'core' });
    expect(run.state.grid.filter((c) => c.kind === 'block' || c.kind === 'pickup').length).toBe(7);
  });

  it('LVL-02 off-board rows are inert for balls and triggers', () => {
    const run = level(
      { 0: '. . . S5 + LV . . .', 1: '. . . . . . . . K' },
      { offRows: 1, launchX: 350 },
    );
    playTurn(run);
    // Everything shifted down one row; nothing in the hidden row was hit or collected.
    expect(cell(run, 0, 3)).toMatchObject({ kind: 'block', hp: 5 });
    expect(cell(run, 0, 4)).toMatchObject({ kind: 'pickup', type: 'ring' });
    expect(cell(run, 0, 5)).toMatchObject({ kind: 'pickup', type: 'laserV' });
    expect(run.state.ballCount).toBe(1);
  });

  it('LVL-08 off-board rows ignore bombs, Shockwave and lasers; hidden Moving blocks wait', () => {
    const run = level(
      { 0: '. . S5 S5 M>5 . . . K', 1: '. . . B1 . . . . .' },
      { offRows: 1, launchX: 350, ability: 'shockwave' },
    );
    playTurn(run);
    // The bomb in row 0 blew up; row −1 (now row 0) is intact; the Moving block didn't move.
    expect(cell(run, 0, 2)).toMatchObject({ kind: 'block', hp: 5 });
    expect(cell(run, 0, 3)).toMatchObject({ kind: 'block', hp: 5 });
    expect(cell(run, 0, 4)).toMatchObject({ kind: 'block', type: 'moving', hp: 5, moveDir: 1 });
    // Shockwave with only hidden blocks above: the lowest on-board block row is hit, never row −1.
    const sw = level(
      { 0: '. S5 . . . . . . K', 6: 'S3 . . . . . . . .' },
      { offRows: 1, ability: 'shockwave' },
    );
    sw.state.meter.charge = 20;
    sw.state.meterFullEmitted = true;
    expect(sw.activateAbility().ok).toBe(true);
    expect(cell(sw, -1, 1)).toMatchObject({ kind: 'block', hp: 5 });
    expect(cell(sw, 5, 0).kind).toBe('empty');
    // Lasers skip hidden rows: LV in col 1 leaves the hidden S5 in col 1 alone.
    const lz = level(
      { 0: '. S5 . . . . . . K', 5: '. LV . . . . . . .' },
      { offRows: 1, launchX: 150 },
    );
    playTurn(lz);
    expect(cell(lz, 0, 1)).toMatchObject({ kind: 'block', hp: 5 });
  });

  it('LVL-06 pre-placed pieces work like committed pieces from turn 1', () => {
    const def = levelDef({
      rows: [
        split('. . . . . . . . K'),
        split('. . . . PB . . . .'),
        split('PA1 . . . . . . . PZ1'),
      ],
      startRow: 6,
    });
    const run = createRun({ mode: { kind: 'level', level: def }, seed: 1, ability: 'powerShot' });
    expect(run.state.pieces.nextPortalPair).toBe(2);
    const evs = playTurn(run); // launchX 450 straight up into the bumper at (5,4)
    expect(of(evs, 'ballBounced').some((e) => e.surface === 'bumper')).toBe(true);
    expect(of(evs, 'blockHit')).toHaveLength(0);
    // A placed portal gets the next free pair number.
    run.state.pieces.queue = ['portal'];
    const r = run.setPlacement({
      type: 'portal',
      entry: { row: 2, col: 2 },
      exit: { row: 2, col: 6 },
    });
    expect(r.ok).toBe(true);
    playTurn(run, { x: 0.6, y: -0.8 });
    const pairs = run.state.grid.flatMap((c) =>
      c.kind === 'piece' && c.type === 'portalEntry' ? [c.pair] : [],
    );
    expect(pairs.sort()).toEqual([1, 2]);
  });

  it('PCE-12 level queue: pieces in listed order; after exhaustion NO_PIECE', () => {
    const def = levelDef({ pieces: ['PB', 'PM', 'PD', 'PS'] });
    const run = createRun({ mode: { kind: 'level', level: def }, seed: 1, ability: 'powerShot' });
    expect(run.pieceQueue()).toEqual(['bumper', 'mirror', 'booster']);
    const placeAt = (type: string, col: number) => {
      const at = { row: 8, col };
      const p =
        type === 'mirror' ? { type: 'mirror' as const, at, dir: '/' as const } : { type, at };
      const r = run.setPlacement(p as never);
      expect(r.ok, type).toBe(true);
      playTurn(run);
    };
    placeAt('bumper', 0);
    expect(run.pieceQueue()).toEqual(['mirror', 'booster', 'splitter']);
    placeAt('mirror', 1);
    placeAt('booster', 2);
    expect(run.pieceQueue()).toEqual(['splitter']);
    placeAt('splitter', 3);
    expect(run.pieceQueue()).toEqual([]);
    expect(run.setPlacement({ type: 'bumper', at: { row: 2, col: 2 } })).toEqual({
      ok: false,
      error: 'NO_PIECE',
    });
  });

  it('LVL-03 the won event carries stars from par3/par2', () => {
    const def = levelDef({ rows: [split('K . . . . . . . .')], startRow: 3, par3: 1, par2: 2 });
    const run = createRun({ mode: { kind: 'level', level: def }, seed: 1, ability: 'powerShot' });
    playTurn(run); // miss (straight up from 450 lands back at 450)
    playTurn(run); // miss
    // Turn 3: the Core is now at row 5, centre (50, 550); aim straight at it.
    const evs = playTurn(run, { x: -400, y: -638 });
    expect(of(evs, 'won')).toEqual([{ t: 'won', turnsUsed: 3, stars: 1 }]);
  });
});

describe('level snapshots (Tech Spec §6.1)', () => {
  it('SNP-04 a level snapshot restores with a level lookup; unknown ids throw UNKNOWN_LEVEL', () => {
    const def = levelDef();
    const run = createRun({ mode: { kind: 'level', level: def }, seed: 11, ability: 'powerShot' });
    run.setPlacement({ type: 'bumper', at: { row: 1, col: 0 } });
    playTurn(run, { x: 0.6, y: -0.8 });
    const snap = run.snapshot();
    expect(snap.config).toEqual({ mode: 'level', levelId: 7 });
    const back = restoreRun(snap, (id) => (id === 7 ? def : undefined));
    expect(stateHash(back)).toBe(stateHash(run));
    expect(back.config.mode).toEqual({ kind: 'level', level: def });
    expect(back.pieceQueue()).toEqual(['mirror']);
    const fail = (f: () => unknown): string => {
      try {
        f();
      } catch (e) {
        return e instanceof SnapshotError ? e.code : 'other';
      }
      return 'none';
    };
    expect(fail(() => restoreRun(snap))).toBe('UNKNOWN_LEVEL');
    expect(fail(() => restoreRun(snap, () => undefined))).toBe('UNKNOWN_LEVEL');
    expect(
      fail(() => restoreRun({ ...snap, config: { mode: 'level', levelId: 8 } }, () => def)),
    ).toBe('UNKNOWN_LEVEL');
  });
});
