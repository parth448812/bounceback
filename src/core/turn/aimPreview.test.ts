import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  __testing,
  arb,
  dirFromDegrees,
  events,
  scenario,
  STRAIGHT_UP,
} from '../../../tests/support/index';
import { stateHash, type Run, type Vec2 } from '../index';

const EMPTY_ROW = '. . . . . . . . .';

function bouncesOfFirstBall(run: Run, dir: Vec2, want: number): Vec2[] {
  run.fire(dir);
  const out: Vec2[] = [];
  let firstId = -1;
  for (let t = 0; t < 5000 && out.length < want && run.state.phase === 'RESOLVING'; t++) {
    run.tick();
    for (const e of events(run)) {
      if (e.t === 'ballLaunched' && firstId < 0) firstId = e.ballId;
      if (e.t === 'ballBounced' && e.ballId === firstId) out.push({ x: e.x, y: e.y });
    }
  }
  return out;
}

describe('aim preview (Tech Spec §5.9)', () => {
  it('AIM-05 aimPreview changes no state and emits no events', () => {
    const run = scenario({ rows: ['. S3 . S1 . . + . .', EMPTY_ROW, '. . S2 . . . . . .'] });
    const before = stateHash(run);
    run.aimPreview(dirFromDegrees(70), 'long');
    run.aimPreview(dirFromDegrees(120), 'short');
    expect(stateHash(run)).toBe(before);
    expect(events(run)).toEqual([]);

    // Every trigger type on the path: the ghost collects, fires, boosts, splits and sinks nothing.
    const all = scenario({
      rows: [
        '. . . LH . . . . .',
        '. . . $ . . . . .',
        '. . . + . . . . .',
        '. . . G . . . . .',
        '. . . PS . . . . .',
        '. . . PD . . . . .',
        '. . . LV . . . . .',
        '. . . LX . . . . .',
        '. . . K . . . . .',
      ],
      mode: 'level',
    });
    const h = stateHash(all);
    for (const mode of ['long', 'short'] as const) all.aimPreview(STRAIGHT_UP, mode);
    expect(stateHash(all)).toBe(h);
    expect(events(all)).toEqual([]);
    expect(all.state.coinsThisRun).toBe(0);
    expect(all.state.ballsGainedThisTurn).toBe(0);
  });

  it('AIM-06 (property) the first preview contact matches the first ball’s first bounce', () => {
    fc.assert(
      fc.property(
        arb.boardRows,
        arb.aim,
        fc.integer({ min: 12, max: 888 }),
        (rows, aim, launchX) => {
          const run = scenario({ rows, launchX });
          const p = run.aimPreview(aim, 'long');
          expect(p).not.toBeNull();
          if (p === null) return;
          const real = bouncesOfFirstBall(run, aim, 2);
          expect(p.points[0]).toEqual({ x: launchX, y: 1188 });
          const c1 = p.points[1];
          const r1 = real[0];
          if (c1 === undefined || r1 === undefined) throw new Error('missing contact');
          expect(Math.abs(c1.x - r1.x)).toBeLessThanOrEqual(1e-9);
          expect(Math.abs(c1.y - r1.y)).toBeLessThanOrEqual(1e-9);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('AIM-06 (property, pieces) preview through bumpers, mirrors and a tentative piece matches the shot', () => {
    fc.assert(
      fc.property(
        arb.pieceBoardRows,
        arb.aim,
        fc.integer({ min: 12, max: 888 }),
        fc.integer({ min: 0, max: 8 }),
        fc.integer({ min: 0, max: 6 }),
        fc.constantFrom('bumper', '/', '\\'),
        (rows, aim, launchX, row, col, kind) => {
          const run = scenario({ rows, launchX });
          if (kind === 'bumper') {
            __testing.setQueue(run, ['bumper']);
            run.setPlacement({ type: 'bumper', at: { row, col } });
          } else {
            __testing.setQueue(run, ['mirror']);
            run.setPlacement({ type: 'mirror', at: { row, col }, dir: kind });
          }
          const p = run.aimPreview(aim, 'long');
          expect(p).not.toBeNull();
          if (p === null) return;
          const real = bouncesOfFirstBall(run, aim, 2);
          const c1 = p.points[1];
          const r1 = real[0];
          if (c1 === undefined || r1 === undefined) throw new Error('missing contact');
          expect(Math.abs(c1.x - r1.x)).toBeLessThanOrEqual(1e-9);
          expect(Math.abs(c1.y - r1.y)).toBeLessThanOrEqual(1e-9);
        },
      ),
      { numRuns: 150 },
    );
  });

  it('AIM-11 setting, moving or clearing a tentative piece changes the preview and nothing else', () => {
    const run = scenario({ rows: [EMPTY_ROW] });
    __testing.setQueue(run, ['bumper']);
    const before = stateHash(run);
    const first = (): Vec2 | undefined => run.aimPreview(STRAIGHT_UP, 'short')?.points[1];
    expect(first()).toEqual({ x: 350, y: 12 });
    run.setPlacement({ type: 'bumper', at: { row: 4, col: 3 } });
    expect(first()?.y).toBeCloseTo(492, 5);
    run.setPlacement({ type: 'bumper', at: { row: 2, col: 3 } });
    expect(first()?.y).toBeCloseTo(292, 5);
    expect(run.state.pieces.tentative).toEqual({ type: 'bumper', at: { row: 2, col: 3 } });
    expect(run.state.grid.every((c) => c.kind === 'empty')).toBe(true);
    expect(events(run)).toEqual([]);
    run.clearPlacement();
    expect(first()).toEqual({ x: 350, y: 12 });
    expect(stateHash(run)).toBe(before);
  });

  it('AIM-07 the short stub is 120 units; long reaches the second contact', () => {
    const run = scenario({ rows: [EMPTY_ROW, EMPTY_ROW, '. . . . S9 . . . .'] });
    const dir = dirFromDegrees(60);
    const short = run.aimPreview(dir, 'short');
    expect(short?.points).toHaveLength(3);
    const [, a, b] = short?.points ?? [];
    if (a === undefined || b === undefined) throw new Error('missing points');
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(120, 9);

    const long = run.aimPreview(dir, 'long');
    expect(long?.points).toHaveLength(3);
    const real = bouncesOfFirstBall(run, dir, 2);
    expect(long?.points[1]?.x).toBeCloseTo(real[0]?.x ?? NaN, 9);
    expect(long?.points[2]?.x).toBeCloseTo(real[1]?.x ?? NaN, 9);
    expect(long?.points[2]?.y).toBeCloseTo(real[1]?.y ?? NaN, 9);
    expect(long?.portalJumps).toEqual([]);
  });

  it('AIM-07 long mode ending on the floor stops at the landing point', () => {
    const run = scenario();
    const p = run.aimPreview(STRAIGHT_UP, 'long');
    expect(p?.points).toHaveLength(3);
    expect(p?.points[1]).toEqual({ x: 350, y: 12 });
    expect(p?.points[2]?.x).toBe(350);
    expect(p?.points[2]?.y).toBeGreaterThanOrEqual(1188);
  });

  it('AIM-08 an invalid aim, or a preview outside AIMING, returns null', () => {
    const run = scenario();
    expect(run.aimPreview({ x: 1, y: 0 }, 'short')).toBeNull();
    expect(run.aimPreview({ x: 0, y: 1 }, 'long')).toBeNull();
    run.fire(STRAIGHT_UP);
    expect(run.aimPreview(STRAIGHT_UP, 'short')).toBeNull();
  });

  it('AIM-09 pickups and off-board rows never stop the guide', () => {
    const ring = scenario({ rows: [EMPTY_ROW, EMPTY_ROW, EMPTY_ROW, '. . . + . . . . .'] });
    expect(ring.aimPreview(STRAIGHT_UP, 'short')?.points[1]).toEqual({ x: 350, y: 12 });

    const off = scenario({ rows: ['S5 S5 S5 S5 S5 S5 S5 . .'], offRows: 1 });
    expect(off.aimPreview(STRAIGHT_UP, 'short')?.points[1]).toEqual({ x: 350, y: 12 });
  });

  it('AIM-12 the guide follows the once-per-flight portal rule: an exit before its entry is no loop', () => {
    const run = scenario({
      rows: [
        EMPTY_ROW,
        EMPTY_ROW,
        '. . . PA1 . . . . .',
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '. . . PZ1 . . . . .',
      ],
    });
    const p = run.aimPreview(STRAIGHT_UP, 'long');
    expect(p?.portalJumps).toHaveLength(1);
    expect((p?.points.length ?? 0) < 12).toBe(true);
    // First contact after the jump is the ceiling, straight above the exit.
    const after = p?.points[(p.portalJumps[0] ?? 0) + 1];
    expect(after).toEqual({ x: 350, y: 12 });
  });

  it('AIM-13 an armed Pierce guide passes through non-Steel blocks and stops at Steel', () => {
    const run = scenario({
      rows: [EMPTY_ROW, EMPTY_ROW, EMPTY_ROW, '. . . S5 . . . . .'],
      ability: 'pierce',
    });
    run.state.meter.charge = 10;
    expect(run.aimPreview(STRAIGHT_UP, 'short')?.points[1]?.y).toBeCloseTo(408, 3);
    expect(run.activateAbility().ok).toBe(true);
    expect(run.aimPreview(STRAIGHT_UP, 'short')?.points[1]).toEqual({ x: 350, y: 12 });

    const steel = scenario({
      rows: [EMPTY_ROW, EMPTY_ROW, '. . . X . . . . .', '. . . S5 . . . . .'],
      ability: 'pierce',
    });
    steel.state.meter.charge = 10;
    steel.activateAbility();
    expect(steel.aimPreview(STRAIGHT_UP, 'short')?.points[1]?.y).toBeCloseTo(308, 3);
  });
});
