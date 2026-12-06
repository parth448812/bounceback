import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  __testing,
  arb,
  events,
  fireAndResolve,
  rowCodes,
  scenario,
  STRAIGHT_UP,
} from '../../../tests/support/index';
import { seedRng } from '../rng';
import {
  createRun,
  PIECE_CODE,
  type Cell,
  type GameEvent,
  type PieceType,
  type Run,
  type RunState,
} from '../index';
import { drawPiece } from './pieces';

const E = '. . . . . . . . .';
const endless = (seed = 1): Run =>
  createRun({ mode: { kind: 'endless' }, seed, ability: 'powerShot' });
const cell = (r: Run, row: number, col: number): Cell => {
  const c = r.state.grid[(row + r.state.offRows) * 9 + col];
  if (c === undefined) throw new Error('out of range');
  return c;
};
const aiming = (r: Run): boolean => r.state.phase === 'AIMING';
const of = <T extends GameEvent['t']>(evs: GameEvent[], t: T) =>
  evs.filter((e): e is Extract<GameEvent, { t: T }> => e.t === t);

/** Run with a known active piece. */
function withQueue(queue: PieceType[], rows: string[] = []): Run {
  const run = scenario({ rows });
  __testing.setQueue(run, queue);
  return run;
}

describe('piece queue and placement (GDD §7, Tech Spec §5.1, §5.6)', () => {
  it('PCE-01 endless start: pieceQueue() has 3 entries, only Bumper/Mirror', () => {
    for (let seed = 0; seed < 50; seed++) {
      const q = endless(seed).pieceQueue();
      expect(q).toHaveLength(3);
      for (const t of q) expect(['bumper', 'mirror']).toContain(t);
    }
    expect(PIECE_CODE).toEqual({
      PB: 'bumper',
      PM: 'mirror',
      PD: 'booster',
      PA: 'portal',
      PS: 'splitter',
    });
  });

  it('PCE-02 setPlacement validation errors', () => {
    const run = withQueue(['bumper', 'mirror'], [E, '. S3 . . . . . . .']);
    expect(run.setPlacement({ type: 'mirror', at: { row: 2, col: 2 }, dir: '/' })).toEqual({
      ok: false,
      error: 'TYPE_MISMATCH',
    });
    for (const at of [
      { row: 11, col: 2 },
      { row: 0, col: 2 }, // Endless keeps row 0 empty (RULE-END-02)
      { row: -1, col: 2 },
      { row: 3, col: 9 },
      { row: 3, col: -1 },
    ]) {
      expect(run.setPlacement({ type: 'bumper', at })).toEqual({
        ok: false,
        error: 'OUT_OF_RANGE',
      });
    }
    expect(run.setPlacement({ type: 'bumper', at: { row: 1, col: 1 } })).toEqual({
      ok: false,
      error: 'CELL_OCCUPIED',
    });
    expect(run.state.pieces.tentative).toBeNull();

    const portal = withQueue(['portal']);
    expect(
      portal.setPlacement({ type: 'portal', entry: { row: 2, col: 2 }, exit: { row: 2, col: 2 } }),
    ).toEqual({ ok: false, error: 'SAME_CELL' });

    const none = withQueue([]);
    expect(none.setPlacement({ type: 'bumper', at: { row: 2, col: 2 } })).toEqual({
      ok: false,
      error: 'NO_PIECE',
    });

    const resolving = withQueue(['bumper']);
    resolving.fire(STRAIGHT_UP);
    expect(resolving.setPlacement({ type: 'bumper', at: { row: 2, col: 2 } })).toEqual({
      ok: false,
      error: 'WRONG_PHASE',
    });
  });

  it('PCE-03 a tentative placement is not in grid; clear removes it; a second one replaces the first', () => {
    const run = withQueue(['mirror']);
    expect(run.setPlacement({ type: 'mirror', at: { row: 3, col: 3 }, dir: '/' })).toEqual({
      ok: true,
      value: undefined,
    });
    expect(cell(run, 3, 3).kind).toBe('empty');
    expect(run.state.pieces.tentative).toEqual({
      type: 'mirror',
      at: { row: 3, col: 3 },
      dir: '/',
    });
    run.setPlacement({ type: 'mirror', at: { row: 4, col: 1 }, dir: '\\' });
    expect(run.state.pieces.tentative).toEqual({
      type: 'mirror',
      at: { row: 4, col: 1 },
      dir: '\\',
    });
    run.clearPlacement();
    expect(run.state.pieces.tentative).toBeNull();
    expect(run.state.grid.every((c) => c.kind === 'empty')).toBe(true);
  });

  it('PCE-03 the tentative placement is a copy of the caller’s object', () => {
    const run = withQueue(['bumper']);
    const p = { type: 'bumper' as const, at: { row: 3, col: 3 } };
    run.setPlacement(p);
    p.at.row = 9;
    expect(run.state.pieces.tentative).toEqual({ type: 'bumper', at: { row: 3, col: 3 } });
  });

  it('PCE-04 fire with a tentative placement commits it and advances the queue by one', () => {
    const run = endless(3);
    const q = run.pieceQueue().slice();
    const active = q[0];
    const at = { row: 6, col: 3 };
    const p =
      active === 'mirror'
        ? { type: 'mirror' as const, at, dir: '\\' as const }
        : { type: 'bumper' as const, at };
    expect(run.setPlacement(p).ok).toBe(true);
    const id = run.state.nextEntityId;
    expect(run.fire({ x: 0.2, y: -1 }).ok).toBe(true);
    const c = cell(run, 6, 3);
    expect(c).toEqual(
      active === 'mirror'
        ? { kind: 'piece', id, type: 'mirror', dir: '\\' }
        : { kind: 'piece', id, type: 'bumper' },
    );
    expect(run.state.pieces.tentative).toBeNull();
    const committed = of(events(run), 'pieceCommitted');
    expect(committed).toHaveLength(1);
    expect(committed[0]).toMatchObject({ placement: p, ids: [id] });
    expect(run.pieceQueue().slice(0, 2)).toEqual(q.slice(1));
    expect(run.pieceQueue()).toHaveLength(3);
    expect(run.state.stats.piecesPlaced).toBe(1);
  });

  it('PCE-05 fire without a placement leaves the queue unchanged', () => {
    const run = endless(4);
    const q = run.pieceQueue().slice();
    const bag = run.state.pieces.bag.slice();
    fireAndResolve(run, STRAIGHT_UP);
    expect(run.pieceQueue()).toEqual(q);
    expect(run.state.pieces.bag).toEqual(bag);
    expect(run.state.stats.piecesPlaced).toBe(0);
    expect(of(events(run), 'pieceCommitted')).toEqual([]);
  });

  it('PCE-11 (property) every refill deals each unlocked type with its multiplicity; locked types never', () => {
    const unlock = { bumper: 1, mirror: 1, booster: 8, portal: 15, splitter: 25 } as const;
    const mult = { bumper: 1, mirror: 2, booster: 1, portal: 1, splitter: 1 } as const;
    fc.assert(
      fc.property(arb.seed, fc.integer({ min: 1, max: 60 }), (seed, turn) => {
        const rng = seedRng(seed);
        const pieces: RunState['pieces'] = {
          queue: [],
          bag: [],
          bagPos: 0,
          levelRemaining: [],
          tentative: null,
          nextPortalPair: 1,
        };
        const types = (Object.keys(unlock) as PieceType[]).filter((t) => unlock[t] <= turn);
        const size = types.reduce((n, t) => n + mult[t], 0);
        for (let refill = 0; refill < 10; refill++) {
          const drawn: PieceType[] = [];
          for (let i = 0; i < size; i++) drawn.push(drawPiece(pieces, turn, rng));
          for (const t of Object.keys(unlock) as PieceType[])
            expect(drawn.filter((x) => x === t)).toHaveLength(unlock[t] <= turn ? mult[t] : 0);
        }
      }),
      { numRuns: 100 },
    );
    // Thresholds: Booster joins on turn 8, Portal on 15, Splitter on 25.
    const bagAt = (turn: number): PieceType[] => {
      const p: RunState['pieces'] = {
        queue: [],
        bag: [],
        bagPos: 0,
        levelRemaining: [],
        tentative: null,
        nextPortalPair: 1,
      };
      drawPiece(p, turn, seedRng(1));
      return [...p.bag].sort();
    };
    expect(bagAt(7)).toEqual(['bumper', 'mirror', 'mirror']);
    expect(bagAt(8)).toEqual(['booster', 'bumper', 'mirror', 'mirror']);
    expect(bagAt(14)).not.toContain('portal');
    expect(bagAt(15)).toContain('portal');
    expect(bagAt(24)).not.toContain('splitter');
    expect(bagAt(25)).toEqual(['booster', 'bumper', 'mirror', 'mirror', 'portal', 'splitter']);
  });

  it('PCE-11 the queue keeps 3 entries and deals the bag in order across commits', () => {
    const run = endless(9);
    const dealt: PieceType[] = [...run.pieceQueue()];
    for (let t = 0; t < 8 && run.state.phase === 'AIMING'; t++) {
      const active = run.pieceQueue()[0];
      const at = { row: 8, col: t % 9 };
      if (cell(run, 8, t % 9).kind !== 'empty') continue;
      run.setPlacement(
        active === 'mirror' ? { type: 'mirror', at, dir: '/' } : { type: 'bumper', at },
      );
      fireAndResolve(run, STRAIGHT_UP);
      const q = run.pieceQueue();
      expect(q).toHaveLength(3);
      dealt.push(q[2] as PieceType);
    }
    for (let i = 0; i + 3 <= dealt.length; i += 3) {
      const chunk = dealt.slice(i, i + 3).sort();
      expect(chunk).toEqual(['bumper', 'mirror', 'mirror']);
    }
  });

  it('PCE-13 placing pieces never changes the rows that spawn', () => {
    const a = endless(21);
    const b = endless(21);
    let compared = 0;
    for (let t = 0; t < 12; t++) {
      if (a.state.phase !== 'AIMING' || b.state.phase !== 'AIMING') break;
      const active = a.pieceQueue()[0];
      for (let col = 0; col < 9; col++) {
        if (cell(a, 7, col).kind !== 'empty') continue;
        const at = { row: 7, col };
        a.setPlacement(
          active === 'mirror' ? { type: 'mirror', at, dir: '\\' } : { type: 'bumper', at },
        );
        break;
      }
      fireAndResolve(a, { x: 0.35, y: -1 });
      fireAndResolve(b, { x: 0.35, y: -1 });
      if (!aiming(a) || !aiming(b)) break;
      expect(rowCodes(a, 0)).toEqual(rowCodes(b, 0));
      compared++;
    }
    expect(a.state.stats.piecesPlaced).toBeGreaterThan(0);
    expect(compared).toBeGreaterThanOrEqual(3);
  });
});
