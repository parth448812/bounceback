import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  __testing,
  arb,
  dirFromDegrees,
  events,
  fireAndResolve,
  scenario,
  STRAIGHT_UP,
  ticksUntil,
} from '../../../tests/support/index';
import type { Ball, GameEvent, Run } from '../index';
import { MIN_VY_SIN } from '../balance';

const speed = (b: Ball): number => Math.hypot(b.vx, b.vy);
const alive = (r: Run): Ball[] => r.state.balls.filter((b) => b.alive);
const of = <T extends GameEvent['t']>(evs: GameEvent[], t: T) =>
  evs.filter((e): e is Extract<GameEvent, { t: T }> => e.t === t);

function ballAt(r: Run, i = 0): Ball {
  const b = r.state.balls[i];
  if (b === undefined) throw new Error(`no ball ${i}`);
  return b;
}

describe('substep physics (Tech Spec §4.2)', () => {
  it('PHY-01 straight up from 350 bounces off the ceiling and lands at exactly 350', () => {
    const run = scenario();
    fireAndResolve(run, STRAIGHT_UP);
    const evs = events(run);
    const bounces = of(evs, 'ballBounced');
    expect(bounces).toHaveLength(1);
    expect(bounces[0]).toMatchObject({ surface: 'ceiling', x: 350, y: 12 });
    expect(of(evs, 'ballLanded')[0]).toMatchObject({ x: 350, setsLaunch: true });
    expect(run.state.launchX).toBe(350);
  });

  it('PHY-02 right-wall bounce on tick 2, not tick 1, keeping speed', () => {
    const run = scenario();
    const b = __testing.placeBall(run, { x: 880, y: 500, vx: 7.2, vy: -9.6 });
    run.tick();
    expect(b.x).toBeCloseTo(887.2, 9);
    expect(of(events(run), 'ballBounced')).toHaveLength(0);
    run.tick();
    expect(b.x).toBeLessThanOrEqual(888);
    expect(b.vx).toBeLessThan(0);
    expect(speed(b)).toBeCloseTo(12, 9);
    const bounces = of(events(run), 'ballBounced');
    expect(bounces).toHaveLength(1);
    expect(bounces[0]?.surface).toBe('wall');
  });

  it('PHY-03/04/05/13 (property) speed, bounds, no penetration, finite state on block boards', () => {
    fc.assert(
      fc.property(
        arb.boardRows,
        arb.aim,
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 12, max: 888 }),
        (rows, aim, balls, launchX) => {
          const run = scenario({ rows, balls, launchX });
          expect(run.fire(aim).ok).toBe(true);
          let ticks = 0;
          while (run.state.phase === 'RESOLVING' && ticks < 3000) {
            run.tick();
            ticks++;
            for (const b of alive(run)) {
              expect(Number.isFinite(b.x) && Number.isFinite(b.y)).toBe(true);
              expect(Number.isFinite(b.vx) && Number.isFinite(b.vy)).toBe(true);
              expect(Math.abs(speed(b) - 12)).toBeLessThanOrEqual(1e-9);
              expect(b.x).toBeGreaterThanOrEqual(12 - 1e-9);
              expect(b.x).toBeLessThanOrEqual(888 + 1e-9);
              expect(b.y).toBeGreaterThanOrEqual(12 - 1e-9);
              expect(b.y).toBeLessThanOrEqual(1200);
              const s = run.state;
              for (let i = 0; i < s.grid.length; i++) {
                const c = s.grid[i];
                if (c?.kind !== 'block') continue;
                const row = Math.floor(i / 9) - s.offRows;
                const col = i % 9;
                const x0 = col * 100 + 4;
                const y0 = row * 100 + 4;
                const inside = b.x > x0 && b.x < x0 + 92 && b.y > y0 && b.y < y0 + 92;
                expect(inside, `ball ${b.id} inside block at (${row},${col})`).toBe(false);
              }
            }
          }
        },
      ),
      { numRuns: 60 },
    );
  });

  it('PHY-03/04/05/13 (property) speed, bounds, no penetration with bumpers and mirrors', () => {
    fc.assert(
      fc.property(
        arb.pieceBoardRows,
        arb.aim,
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 12, max: 888 }),
        (rows, aim, balls, launchX) => {
          const run = scenario({ rows, balls, launchX });
          expect(run.fire(aim).ok).toBe(true);
          let ticks = 0;
          while (run.state.phase === 'RESOLVING' && ticks < 3000) {
            run.tick();
            ticks++;
            for (const b of alive(run)) {
              expect(Number.isFinite(b.x) && Number.isFinite(b.y)).toBe(true);
              expect(Math.abs(speed(b) - 12)).toBeLessThanOrEqual(1e-9);
              expect(b.x).toBeGreaterThanOrEqual(12 - 1e-9);
              expect(b.x).toBeLessThanOrEqual(888 + 1e-9);
              expect(b.y).toBeGreaterThanOrEqual(12 - 1e-9);
              expect(b.y).toBeLessThanOrEqual(1200);
              const s = run.state;
              for (let i = 0; i < s.grid.length; i++) {
                const c = s.grid[i];
                const row = Math.floor(i / 9) - s.offRows;
                const col = i % 9;
                if (c?.kind === 'block') {
                  const x0 = col * 100 + 4;
                  const y0 = row * 100 + 4;
                  const inside = b.x > x0 && b.x < x0 + 92 && b.y > y0 && b.y < y0 + 92;
                  expect(inside, `ball ${b.id} inside block at (${row},${col})`).toBe(false);
                } else if (c?.kind === 'piece' && c.type === 'bumper') {
                  const d = Math.hypot(b.x - (col * 100 + 50), b.y - (row * 100 + 50));
                  expect(d, `ball ${b.id} inside bumper at (${row},${col})`).toBeGreaterThanOrEqual(
                    30,
                  );
                }
              }
            }
          }
        },
      ),
      { numRuns: 60 },
    );
  });

  it('PHY-04 a bumper beside the wall cannot push a ball through it (wedge regression)', () => {
    const rows = Array.from({ length: 9 }, () => '. . . . . . . . .');
    rows[5] = '. . . . . . . . PB';
    const run = scenario({ rows });
    const b = __testing.placeBall(run, { x: 885, y: 700, vx: 0, vy: -12 });
    for (let i = 0; i < 300 && b.alive; i++) {
      run.tick();
      expect(b.x).toBeLessThanOrEqual(888);
      expect(Math.hypot(b.x - 850, b.y - 550)).toBeGreaterThanOrEqual(30);
      expect(Math.abs(speed(b) - 12)).toBeLessThanOrEqual(1e-9);
    }
    expect(of(events(run), 'ballBounced').some((e) => e.surface === 'bumper')).toBe(true);
  });

  it('PHY-15 a ball heading at a bumper center reverses exactly, with no damage events', () => {
    const run = scenario({
      rows: ['. . . . . . . . .', '. . . . . . . . .', '. . . PB . . . . .'],
    });
    run.fire(STRAIGHT_UP);
    const b = ballAt(run);
    ticksUntil(run, () => b.vy > 0, 200);
    expect(b.vx).toBe(0);
    expect(b.vy).toBe(12);
    expect(b.y).toBeGreaterThanOrEqual(292);
    const evs = events(run);
    expect(of(evs, 'ballBounced')[0]).toMatchObject({ surface: 'bumper', entityId: 1 });
    expect(of(evs, 'blockHit')).toEqual([]);
    expect(run.state.grid[2 * 9 + 3]).toEqual({ kind: 'piece', id: 1, type: 'bumper' });
  });

  it('PHY-16 mirror /: a ball moving straight up into its lower-right face exits right and down', () => {
    // Cell (2,3): segment (310,290)–(390,210); x = 360 meets the lower-right face.
    const run = scenario({
      rows: ['. . . . . . . . .', '. . . . . . . . .', '. . . PM/ . . . . .'],
      launchX: 360,
    });
    run.fire(STRAIGHT_UP);
    const b = ballAt(run);
    ticksUntil(run, () => b.vx !== 0, 200);
    expect(b.vx).toBeGreaterThan(0);
    expect(b.vy).toBeCloseTo(12 * MIN_VY_SIN, 12);
    expect(speed(b)).toBeCloseTo(12, 12);
    expect(of(events(run), 'ballBounced')[0]).toMatchObject({ surface: 'mirror', entityId: 1 });
  });

  it('PHY-06 a bounce that leaves |vy| below the minimum is pushed to exactly the minimum', () => {
    const run = scenario({
      rows: ['', '', '', '', '', '. . . S9 . . . . .'].map((r) => r || '. . . . . . . . .'),
    });
    const vy = -0.2;
    const b = __testing.placeBall(run, { x: 280, y: 550, vx: Math.sqrt(144 - vy * vy), vy });
    ticksUntil(run, () => b.vx < 0, 20);
    expect(b.vy).toBeCloseTo(-12 * MIN_VY_SIN, 12);
    expect(speed(b)).toBeCloseTo(12, 12);
  });

  it('PHY-07 seam smoothing: two adjacent squares act as one flat surface; a seam hit damages both', () => {
    const run = scenario({
      rows: ['. . . . . . . . .', '. . . . . . . . .', '. S5 S5 . . . . . .'],
      launchX: 200,
    });
    run.fire(STRAIGHT_UP);
    const b = ballAt(run);
    ticksUntil(run, () => b.vy > 0, 200);
    expect(b.vx).toBe(0);
    expect(b.vy).toBe(12);
    const evs = events(run);
    const hits = of(evs, 'blockHit');
    expect(hits.map((h) => [h.blockId, h.hpAfter])).toEqual([
      [1, 4],
      [2, 4],
    ]);
    // One bounce, off the first (deepest, then row-major) contact.
    expect(of(evs, 'ballBounced')).toHaveLength(1);
    expect(of(evs, 'ballBounced')[0]).toMatchObject({ surface: 'block', entityId: 1 });
  });

  it('PHY-18 a ball touching two blocks at once damages both, from any angle; away from the seam only one', () => {
    // Diagonal approach into the seam between (2,1) and (2,2): both hit once, one bounce.
    const vx = 4.8;
    const vy = -Math.sqrt(144 - vx * vx);
    const diag = scenario({
      rows: ['. . . . . . . . .', '. . . . . . . . .', '. S5 S5 . . . . . .'],
    });
    __testing.placeBall(diag, { x: 200 - 132 * (vx / -vy), y: 440, vx, vy });
    ticksUntil(diag, (r) => (r.state.balls[0]?.vy ?? 0) > 0, 200);
    const dh = of(events(diag), 'blockHit');
    expect(dh.map((h) => h.blockId).sort()).toEqual([1, 2]);
    // Side seam: two blocks stacked in a column, ball moving right into the seam between them.
    const side = scenario({
      rows: ['. . . . . . . . .', '. . . . S5 . . . .', '. . . . S5 . . . .'],
    });
    const sy = -3.6;
    const sx = Math.sqrt(144 - sy * sy);
    __testing.placeBall(side, { x: 300, y: 200 - sy * (92 / sx), vx: sx, vy: sy });
    ticksUntil(side, (r) => (r.state.balls[0]?.vx ?? 0) < 0, 200);
    expect(
      of(events(side), 'blockHit')
        .map((h) => h.blockId)
        .sort(),
    ).toEqual([1, 2]);
    // 20 units off the seam: only the block under the ball is hit.
    const off = scenario({
      rows: ['. . . . . . . . .', '. . . . . . . . .', '. S5 S5 . . . . . .'],
      launchX: 175,
    });
    off.fire(STRAIGHT_UP);
    ticksUntil(off, (r) => (r.state.balls[0]?.vy ?? 0) > 0, 200);
    expect(of(events(off), 'blockHit').map((h) => h.blockId)).toEqual([1]);
  });

  it('PHY-09 an S1 is destroyed on hit and the ball still reflects', () => {
    const run = scenario({
      rows: ['. . . . . . . . .', '. . . . . . . . .', '. . . S1 . . . . .'],
    });
    run.fire(STRAIGHT_UP);
    const b = ballAt(run);
    ticksUntil(run, () => b.vy > 0, 200);
    const evs = events(run);
    expect(of(evs, 'blockDestroyed')[0]).toMatchObject({
      blockId: 1,
      row: 2,
      col: 3,
      type: 'square',
      cause: 'ball',
    });
    expect(run.state.grid[2 * 9 + 3]?.kind).toBe('empty');
    expect(b.y).toBeGreaterThan(296);
  });

  it('PHY-10 two identical balls move identically (no ball–ball collision)', () => {
    const run = scenario({ rows: ['. S3 . S2 . . . . .', '. . S4 . . . . . .'] });
    const a = __testing.placeBall(run, { x: 333, y: 900, vx: -7.2, vy: -9.6 });
    const c = __testing.placeBall(run, { x: 333, y: 900, vx: -7.2, vy: -9.6 });
    for (let i = 0; i < 400 && a.alive; i++) {
      run.tick();
      expect([c.x, c.y, c.vx, c.vy, c.alive]).toEqual([a.x, a.y, a.vx, a.vy, a.alive]);
    }
  });

  it('PHY-11 the first regular ball to land sets nextLaunchX, clamped to [12, 888]', () => {
    const run = scenario();
    __testing.placeBall(run, { x: 100, y: 980, vx: 0, vy: 12 });
    __testing.placeBall(run, { x: 500, y: 900, vx: 0, vy: 12 });
    fireAndResolveFromHere(run);
    expect(run.state.launchX).toBe(100);

    const low = scenario();
    __testing.placeBall(low, { x: 5, y: 985, vx: 0, vy: 12 });
    fireAndResolveFromHere(low);
    expect(low.state.launchX).toBe(12);

    const high = scenario();
    __testing.placeBall(high, { x: 899, y: 1185, vx: 0, vy: 12 });
    fireAndResolveFromHere(high);
    expect(high.state.launchX).toBe(888);
  });

  it('PHY-12 a bonus ball landing first never sets nextLaunchX', () => {
    const run = scenario();
    __testing.placeBall(run, { x: 100, y: 980, vx: 0, vy: 12, bonus: true });
    __testing.placeBall(run, { x: 500, y: 900, vx: 0, vy: 12 });
    fireAndResolveFromHere(run);
    const landed = of(events(run), 'ballLanded');
    expect(landed[0]).toMatchObject({ x: 100, setsLaunch: false });
    expect(landed[1]).toMatchObject({ x: 500, setsLaunch: true });
    expect(run.state.launchX).toBe(500);
  });

  it('PHY-14 an exposed corner of a lone block gives a diagonal normal', () => {
    const rows = ['', '', '', '', '', '. . . S9 . . . . .'].map((r) => r || '. . . . . . . . .');
    const run = scenario({ rows, launchX: 300 });
    run.fire(STRAIGHT_UP);
    const b = ballAt(run);
    ticksUntil(run, () => b.vy > 0, 200);
    expect(b.vx).toBeLessThan(0);
    expect(speed(b)).toBeCloseTo(12, 12);
  });

  it('PHY-14 a ball clipping a corner at an angle keeps speed and leaves the block', () => {
    const run = scenario({ rows: ['. . . . . . . . .', '. . . S9 . . . . .'] });
    fireAndResolve(run, dirFromDegrees(100));
    expect(run.state.phase).toBe('AIMING');
  });
});

function fireAndResolveFromHere(run: Run): void {
  let n = 0;
  while (run.state.phase === 'RESOLVING' && n++ < 5000) run.tick();
}
