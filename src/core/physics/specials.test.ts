// M4 specials: triangles, bombs, steel, clusters, moving blocks, coins, lasers, boosters, portals,
// splitters, Golden Core, abilities (Test Plan §4.5–4.12).
import { describe, expect, it } from 'vitest';
import {
  __testing,
  events,
  fireAndResolve,
  resolve,
  scenario,
  STRAIGHT_UP,
  ticksUntil,
  type ScenarioOpts,
} from '../../../tests/support/index';
import {
  MAX_ABILITY_BUYS,
  restoreRun,
  type Ball,
  type BlockCell,
  type Cell,
  type GameEvent,
  type Run,
} from '../index';

const E = '. . . . . . . . .';
const rows = (spec: Record<number, string>, n = 12): string[] =>
  Array.from({ length: n }, (_, i) => spec[i] ?? E);
const of = <T extends GameEvent['t']>(evs: GameEvent[], t: T) =>
  evs.filter((e): e is Extract<GameEvent, { t: T }> => e.t === t);
const cell = (r: Run, row: number, col: number): Cell => {
  const c = r.state.grid[(row + r.state.offRows) * 9 + col];
  if (c === undefined) throw new Error('out of range');
  return c;
};
const block = (r: Run, row: number, col: number): BlockCell => {
  const c = cell(r, row, col);
  if (c.kind !== 'block') throw new Error(`no block at (${row},${col}): ${c.kind}`);
  return c;
};
const ballAt = (r: Run, i = 0): Ball => {
  const b = r.state.balls[i];
  if (b === undefined) throw new Error(`no ball ${i}`);
  return b;
};
const charge = (r: Run): void => {
  r.state.meter.charge = 10 * r.state.ballCount;
};
const make = (spec: Record<number, string>, o: ScenarioOpts = {}): Run =>
  scenario({ rows: rows(spec), ...o });
/** Collect every event until the turn ends (draining as we go, so nothing overflows). */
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

describe('triangles (RULE-BLK-02)', () => {
  it('BLK-02 each orientation deflects along its hypotenuse (table-driven)', () => {
    const cases = [
      { shape: 'TNE', from: 'below', vx: (v: number) => v < 0 },
      { shape: 'TNW', from: 'below', vx: (v: number) => v > 0 },
      { shape: 'TSE', from: 'above', vx: (v: number) => v < 0 },
      { shape: 'TSW', from: 'above', vx: (v: number) => v > 0 },
      { shape: 'TSE', from: 'below', vx: (v: number) => v === 0 },
      { shape: 'TSW', from: 'below', vx: (v: number) => v === 0 },
    ] as const;
    for (const k of cases) {
      const run = make({ 2: `. . . ${k.shape}90 . . . . .` });
      const up = k.from === 'below';
      __testing.placeBall(run, { x: 350, y: up ? 450 : 120, vx: 0, vy: up ? -12 : 12 });
      const vy0 = up ? -12 : 12;
      ticksUntil(
        run,
        (r) => r.state.balls.some((b) => b.alive && (b.vx !== 0 || b.vy * vy0 < 0)),
        100,
      );
      const b = ballAt(run);
      expect(k.vx(b.vx), `${k.shape} from ${k.from}: vx ${b.vx}`).toBe(true);
      expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(12, 9);
      expect(block(run, 2, 3).hp).toBe(89);
    }
  });

  it('PHY-08 tie rule without seam smoothing: the col 1 collider resolves first', () => {
    const run = make({ 2: '. S9 TSW9 . . . . . .' });
    __testing.placeBall(run, { x: 200, y: 400, vx: 0, vy: -12 });
    ticksUntil(run, (r) => r.state.balls[0]?.vy !== -12, 100);
    const hits = of(events(run), 'blockHit');
    expect(hits[0]?.blockId).toBe(1);
  });
});

describe('bombs, steel, clusters (RULE-BLK-03..05)', () => {
  it('BLK-03 a bomb destroys its 8 neighbours incl. Steel; the ring, piece and Core remain', () => {
    const run = make({
      2: '. . S9 X + . . . .',
      3: '. . K B1 S9 . . . .',
      4: '. . PB . S9 . . . .',
    });
    const evs = playTurn(run);
    expect(of(evs, 'bombExploded')).toEqual([{ t: 'bombExploded', blockId: 5, row: 3, col: 3 }]);
    const destroyed = of(evs, 'blockDestroyed').map((e) => [e.blockId, e.cause]);
    expect(destroyed).toEqual([
      [5, 'ball'],
      [1, 'bomb'],
      [2, 'bomb'],
      [6, 'bomb'],
      [8, 'bomb'],
    ]);
    // After the advance everything sits one row lower.
    expect(cell(run, 3, 4)).toMatchObject({ kind: 'pickup', type: 'ring' });
    expect(cell(run, 4, 2)).toMatchObject({ kind: 'core' });
    expect(cell(run, 5, 2)).toMatchObject({ kind: 'piece', type: 'bumper' });
    expect(run.state.meter.charge).toBe(1);
    expect(run.state.stats.blocksDestroyed).toBe(5);
  });

  it('BLK-04 a bomb chain explodes breadth-first, row-major within each wave', () => {
    const run = make({ 2: '. . S9 . . S9 . . .', 3: '. . . B1 B9 . . . .' });
    const evs = playTurn(run);
    expect(of(evs, 'bombExploded').map((e) => e.blockId)).toEqual([3, 4]);
    expect(of(evs, 'blockDestroyed').map((e) => [e.blockId, e.cause])).toEqual([
      [3, 'ball'],
      [1, 'bomb'],
      [4, 'bomb'],
      [2, 'bomb'],
    ]);
  });

  it('BLK-05 Steel: balls bounce off it with no damage; lasers skip it; Shockwave destroys it', () => {
    const straight = make({ 2: '. . . X . . . . .' });
    const e2 = playTurn(straight);
    expect(of(e2, 'blockHit')).toEqual([]);
    expect(of(e2, 'ballBounced').some((b) => b.surface === 'block' && b.entityId === 1)).toBe(true);
    expect(block(straight, 3, 3)).toMatchObject({ type: 'steel', hp: Infinity });

    const laser = make({ 6: 'X S5 . LH . . . . .' });
    playTurn(laser);
    expect(block(laser, 7, 0).type).toBe('steel');
    expect(block(laser, 7, 1).hp).toBe(3); // the ball crossed the laser up and down

    const sw = make({ 4: '. X . . . . . . .' }, { ability: 'shockwave' });
    charge(sw);
    expect(sw.activateAbility()).toEqual({ ok: true, value: undefined });
    expect(cell(sw, 4, 1).kind).toBe('empty');
  });

  it('BLK-06 a cluster at (2,3) releases bonus balls at (350,250) with (−7.2,−9.6) and (7.2,−9.6)', () => {
    const run = make({ 2: '. . . C1 . . . . .' });
    run.fire(STRAIGHT_UP);
    ticksUntil(run, (r) => r.state.balls.filter((b) => b.alive).length === 3, 200);
    const spawned = of(events(run), 'bonusBallSpawned');
    expect(spawned.map((e) => e.source)).toEqual(['cluster', 'cluster']);
    const bonus = run.state.balls.filter((b) => b.alive && b.bonus);
    expect(bonus.map((b) => [b.vx, b.vy])).toEqual([
      [-7.2, -9.6],
      [7.2, -9.6],
    ]);
    for (const b of bonus) {
      // Spawned at the center; it may already have moved one substep.
      const k = b.vx !== 0 ? (b.x - 350) / b.vx : 0;
      expect([0, 0.5]).toContain(Math.round(k * 1e9) / 1e9);
      expect(b.y).toBeCloseTo(250 + k * b.vy, 9);
    }
    resolve(run);
    expect(run.state.launchX).toBe(350); // bonus balls never set the launch point
  });
});

describe('moving blocks (RULE-BLK-06)', () => {
  const moved = (spec: string, launchX = 50): string[] => {
    const run = make({ 2: spec }, { launchX });
    fireAndResolve(run, STRAIGHT_UP);
    const out: string[] = [];
    for (let c = 0; c < 9; c++) {
      const x = cell(run, 3, c);
      out.push(
        x.kind === 'block' && x.type === 'moving'
          ? x.moveDir === 1
            ? 'M>'
            : 'M<'
          : x.kind === 'empty'
            ? '.'
            : 'o',
      );
    }
    return out;
  };

  it('BLK-07 free → moves; blocked → reverses and moves; both blocked → stays reversed', () => {
    expect(moved('. . . M>5 . . . . .').join(' ')).toBe('. . . . M> . . . .');
    expect(moved('. . . M>5 S9 . . . .').join(' ')).toBe('. . M< . o . . . .');
    expect(moved('. . S9 M>5 S9 . . . .').join(' ')).toBe('. . o M< o . . . .');
    expect(moved('. . . . . . . . M>5').join(' ')).toBe('. . . . . . . M< .');
    expect(moved('M<5 . . . . . . . .', 850).join(' ')).toBe('. M> . . . . . . .');
  });

  it('BLK-08 M> M> . . . → . M> M> . .', () => {
    expect(moved('. M>5 M>5 . . . . . .').join(' ')).toBe('. . M> M> . . . . .');
    expect(moved('. . . M<5 M<5 . . . .').join(' ')).toBe('. . M< M< . . . . .');
  });

  it('PCE-07 Moving blocks treat pieces and the Golden Core as occupied', () => {
    expect(moved('. . . M>5 PB . . . .').join(' ')).toBe('. . M< . o . . . .');
    expect(moved('. . PD M>5 G . . . .').join(' ')).toBe('. . o M< o . . . .');
  });
});

describe('coins and lasers (RULE-PU-02..05)', () => {
  it('PU-02 a coin → coinsThisRun +1, removed', () => {
    const run = make({ 5: '. . . $ . . . . .' });
    const evs = playTurn(run);
    expect(of(evs, 'pickupCollected')).toEqual([
      { t: 'pickupCollected', pickupId: 1, type: 'coin', auto: false },
    ]);
    expect(run.state.coinsThisRun).toBe(1);
    expect(cell(run, 6, 3).kind).toBe('empty');
  });

  it('PU-03 LH: one entry damages both squares in its row, not the Steel; a re-entry fires again', () => {
    const run = make({ 4: 'S5 . LH X . . S5 . .' }, { launchX: 250 });
    run.fire(STRAIGHT_UP);
    ticksUntil(run, (r) => r.state.balls[0]?.alive === true && r.state.balls[0].y < 400);
    const first = events(run);
    expect(of(first, 'laserFired')).toEqual([
      { t: 'laserFired', pickupId: 2, type: 'laserH', row: 4, col: 2 },
    ]);
    expect(of(first, 'blockHit')).toEqual([
      { t: 'blockHit', blockId: 1, hpAfter: 4, by: 'laser' },
      { t: 'blockHit', blockId: 4, hpAfter: 4, by: 'laser' },
    ]);
    expect(block(run, 4, 3)).toMatchObject({ type: 'steel', hp: Infinity });
    expect(cell(run, 4, 2)).toMatchObject({ kind: 'pickup', firedThisTurn: true });
    expect(run.state.meter.charge).toBe(0); // laser damage never charges the meter
    expect(run.state.stats.damageDealt).toBe(0);
    resolve(run);
    expect(block(run, 5, 0).hp).toBe(3);
    expect(block(run, 5, 6).hp).toBe(3);
  });

  it('PU-04 LV hits its column; LX hits row + column', () => {
    const v = make({
      2: '. . S5 . . . . . .',
      8: '. . X . . . . . .',
      9: '. . S5 . . . . . .',
      6: 'S5 . LV . . . . . .',
    });
    __testing.placeBall(v, { x: 250, y: 720, vx: 0, vy: -12 });
    ticksUntil(v, (r) => (r.state.balls[0]?.y ?? 0) < 680, 100);
    expect(block(v, 2, 2).hp).toBe(4);
    expect(block(v, 9, 2).hp).toBe(4);
    expect(block(v, 6, 0).hp).toBe(5);

    const x = make({
      1: '. . . . . . S5 . .',
      6: 'S5 . . . . . LX . S5',
      10: '. . . . . . S5 . .',
    });
    __testing.placeBall(x, { x: 650, y: 720, vx: 0, vy: -12 });
    ticksUntil(x, (r) => (r.state.balls[0]?.y ?? 0) < 680, 100);
    const hits = of(events(x), 'blockHit').map((e) => e.blockId);
    expect(hits).toEqual([1, 2, 4, 5]); // row-major: (1,6), (6,0), (6,8), (10,6)
  });

  it('PU-05 laser damage = shot damage + the triggering ball’s booster bonus (BLK-09 meter)', () => {
    const run = make({
      2: '. . . S9 . . . . .',
      5: '. . . PD . . . . .',
      6: 'S9 . . LH . . . . .',
    });
    const evs = playTurn(run);
    // Up: laser (1), booster → +1, S9 hit for 2; down: booster → +2, laser (3).
    expect(of(evs, 'boosted').map((e) => e.damageBonus)).toEqual([1, 2]);
    expect(of(evs, 'blockHit').map((e) => [e.blockId, e.hpAfter, e.by])).toEqual([
      [3, 8, 'laser'],
      [1, 7, 'ball'],
      [3, 5, 'laser'],
    ]);
    expect(run.state.meter.charge).toBe(2); // BLK-09: ball damage incl. booster bonus only
    expect(run.state.stats.damageDealt).toBe(2);
  });

  it('PU-08 / TRN-02 fired lasers are removed at END_TURN; unfired ones persist or leave via row 11', () => {
    const run = make({
      3: '. . . LH . . . . .',
      5: '. . . . . . LV . .',
      10: 'LX . . . . . . . .',
    });
    fireAndResolve(run, STRAIGHT_UP);
    expect(cell(run, 4, 3).kind).toBe('empty');
    expect(cell(run, 6, 6)).toMatchObject({ kind: 'pickup', type: 'laserV', firedThisTurn: false });
    expect(cell(run, 11, 0).kind).toBe('empty');
  });
});

describe('END_TURN specials (GDD §5.1)', () => {
  it('TRN-05 Steel advancing into row 11 → removed, no loss', () => {
    const run = make({ 10: '. . . X . . . . .' }, { launchX: 50 });
    fireAndResolve(run, STRAIGHT_UP);
    expect(run.state.phase).toBe('AIMING');
    expect(cell(run, 11, 3).kind).toBe('empty');
  });

  it('TRN-06 a coin advancing into row 11 is auto-collected', () => {
    const run = make({ 10: '. . . $ . . . . .' }, { launchX: 50 });
    const evs = playTurn(run);
    expect(of(evs, 'pickupCollected')).toEqual([
      { t: 'pickupCollected', pickupId: 1, type: 'coin', auto: true },
    ]);
    expect(run.state.coinsThisRun).toBe(1);
  });

  it('TRN-13 a portal reaching row 11 removes its partner too (either end)', () => {
    const run = make(
      { 3: '. . . . . . . PA2 .', 5: '. . . . . . PZ1 . .', 10: '. . PA1 . PZ2 . . . .' },
      { launchX: 50 },
    );
    fireAndResolve(run, STRAIGHT_UP);
    expect(run.state.phase).toBe('AIMING');
    for (const c of run.state.grid) expect(c.kind).not.toBe('piece');
  });

  it('COR-09 a Golden Core leaving the bottom is removed silently, no loss', () => {
    const run = make({ 10: '. . . G . . . . .' }, { launchX: 50 });
    fireAndResolve(run, STRAIGHT_UP);
    expect(run.state.phase).toBe('AIMING');
    expect(run.state.coinsThisRun).toBe(0);
    expect(cell(run, 11, 3).kind).toBe('empty');
  });
});

describe('Booster, Portal, Splitter (RULE-PC-12..14)', () => {
  it('PCE-06 committed pieces advance and take no damage from balls, bombs, Shockwave or lasers', () => {
    const run = make({ 3: '. . . B1 PD . . . .', 6: 'PS . . LH . . . . .' });
    fireAndResolve(run, STRAIGHT_UP);
    expect(cell(run, 4, 4)).toMatchObject({ kind: 'piece', type: 'booster' });
    expect(cell(run, 7, 0)).toMatchObject({ kind: 'piece', type: 'splitter' });

    const sw = make({ 5: 'S5 PM/ . . . . . . .' }, { ability: 'shockwave' });
    charge(sw);
    sw.activateAbility();
    expect(cell(sw, 5, 0).kind).toBe('empty');
    expect(cell(sw, 5, 1)).toMatchObject({ kind: 'piece', type: 'mirror' });
  });

  it('PCE-08 Booster: +1 per entry, capped at +2 across three; a block hit takes 1 + bonus', () => {
    const run = make({
      2: '. . . S9 . . . . .',
      6: '. . . PD . . . . .',
      7: '. . . PD . . . . .',
      8: '. . . PD . . . . .',
    });
    const evs = playTurn(run);
    expect(of(evs, 'boosted').map((e) => e.damageBonus)).toEqual([1, 2]);
    expect(of(evs, 'blockHit')).toEqual([{ t: 'blockHit', blockId: 1, hpAfter: 6, by: 'ball' }]);
  });

  it('PCE-09 Portal: entry → exit center with the same velocity, once; entering an exit does nothing', () => {
    const run = make({ 4: '. . . . . . PZ1 . .', 8: '. . . PA1 . . . . .' });
    run.fire(STRAIGHT_UP);
    ticksUntil(run, (r) => (r.state.balls[0]?.x ?? 0) > 600, 200);
    const b = ballAt(run);
    expect(b.x).toBe(650);
    expect([450, 444]).toContain(b.y);
    expect([b.vx, b.vy]).toEqual([0, -12]);
    expect(of(events(run), 'portalTravel')).toEqual([{ t: 'portalTravel', ballId: b.id, pair: 1 }]);
    resolve(run);
    expect(of(events(run), 'portalTravel')).toEqual([]); // came back down through the exit
    expect(run.state.launchX).toBe(650);
  });

  it('PCE-16 a ball uses a portal pair at most once per flight: an exit before its entry is no loop', () => {
    // Exit straight below the entry: the ball jumps once, then passes the entry like an empty cell.
    const run = make({ 2: '. . . PA1 . . . . .', 8: '. . . PZ1 . . . . .' });
    const evs = playTurn(run);
    expect(of(evs, 'portalTravel')).toHaveLength(1);
    expect(run.state.turn).toBe(2);
    expect(of(evs, 'turnEnded')).toEqual([{ t: 'turnEnded', turn: 1, recalled: false }]);

    // A laser on that line fires on each entry, but the loop no longer multiplies it (QA-T1-02).
    const laser = make({
      2: '. . . PA1 . . . . .',
      5: 'S200 . . LH . . . . .',
      8: '. . . PZ1 . . . . .',
    });
    const le = playTurn(laser);
    expect(of(le, 'portalTravel')).toHaveLength(1);
    expect(of(le, 'blockHit').filter((e) => e.by === 'laser').length).toBeLessThanOrEqual(3);
  });

  it('PCE-10 Splitter: a regular ball becomes three (±30°); no second split per flight; bonus balls never split', () => {
    const run = make({ 6: '. . . PS . . . . .' });
    const evs = playTurn(run);
    expect(of(evs, 'bonusBallSpawned')).toHaveLength(2);
    expect(of(evs, 'bonusBallSpawned').every((e) => e.source === 'splitter')).toBe(true);

    const up = make({ 6: '. . . PS . . . . .' });
    __testing.placeBall(up, { x: 350, y: 720, vx: 0, vy: -12 });
    ticksUntil(up, (r) => r.state.balls.filter((x) => x.alive).length === 3, 100);
    const [reg, left, right] = up.state.balls.filter((x) => x.alive);
    expect([reg?.vx, reg?.vy]).toEqual([0, -12]);
    expect(left?.bonus).toBe(true);
    expect(right?.bonus).toBe(true);
    // Straight up rotated by +30° and −30°: (∓6, −10.392…), speed kept.
    expect(left?.vx).toBeCloseTo(-6, 9);
    expect(right?.vx).toBeCloseTo(6, 9);
    expect(left?.vy).toBeCloseTo(-10.392304845413264, 9);
    expect(right?.vy).toBeCloseTo(-10.392304845413264, 9);
    for (const b of [left, right]) expect(Math.hypot(b?.vx ?? 0, b?.vy ?? 0)).toBeCloseTo(12, 9);
    expect(reg?.splitN).toBe(1);
  });

  it('PCE-15 a Splitter adds +1 ball for next turn the first time a regular ball goes through it each turn', () => {
    const run = make({ 6: '. . . PS . . . . .' }, { balls: 3, mode: 'level' });
    const evs = playTurn(run);
    expect(of(evs, 'splitGain')).toHaveLength(1);
    expect(run.state.ballCount).toBe(4);
    // Next turn it pays again (once).
    const again = playTurn(run);
    expect(of(again, 'splitGain')).toHaveLength(1);
    expect(run.state.ballCount).toBe(5);
    // Two splitters in the path → +2.
    const two = make({ 4: '. . . PS . . . . .', 6: '. . . PS . . . . .' }, { mode: 'level' });
    playTurn(two);
    expect(two.state.ballCount).toBe(3);
  });

  it('PCE-14 after fire() the pool covers ballCount × (1 + splitters) + 2 × clusters; tick never grows it', () => {
    const run = make(
      {
        1: '. . . C1 . . . . .',
        2: '. . . C1 . . . . .',
        4: '. . . PS . . . . .',
        6: '. . . PS . . . . .',
      },
      { balls: 30 },
    );
    run.fire(STRAIGHT_UP);
    const cap = run.state.balls.length;
    expect(cap).toBeGreaterThanOrEqual(30 * (1 + 2 * 2) + 2 * 2);
    const evs: GameEvent[] = [];
    while (run.state.phase === 'RESOLVING') {
      run.tick();
      evs.push(...events(run));
      expect(run.state.balls.length).toBe(cap);
    }
    expect(of(evs, 'bonusBallSpawned')).toHaveLength(124);
  });
});

describe('Golden Core (RULE-CORE-10)', () => {
  it('COR-08 sinking it destroys the lowest block row (Steel incl., Bombs explode), +3 coins; the turn goes on', () => {
    const run = make({
      2: 'S9 . . . . . . . .',
      3: '. . . . . . S9 . .',
      4: 'S9 . . . . B1 . . X',
      6: '. . . G . . . . .',
    });
    const evs = playTurn(run);
    expect(of(evs, 'coreSunk').map((e) => e.golden)).toEqual([true]);
    expect(of(evs, 'blockDestroyed').map((e) => [e.row, e.col, e.cause])).toEqual([
      [4, 0, 'goldenCore'],
      [4, 5, 'goldenCore'],
      [4, 8, 'goldenCore'],
      [3, 6, 'bomb'],
    ]);
    expect(run.state.coinsThisRun).toBe(3);
    expect(run.state.meter.charge).toBe(0);
    expect(run.state.phase).toBe('AIMING');
    expect(block(run, 3, 0).hp).toBe(9);
    for (const c of run.state.grid) expect(c.kind).not.toBe('core');
  });
});

describe('abilities (GDD §8, Tech Spec §5.8)', () => {
  it('ABL-01 cap = 10 × ballCount; charge never exceeds it; meterFull once per fill', () => {
    const run = make({ 2: '. . . S99 . . . . .' }, { balls: 3 });
    run.state.meter.charge = 28;
    const evs = playTurn(run);
    expect(run.state.meter.charge).toBe(30);
    expect(of(evs, 'meterFull')).toHaveLength(1);
    expect(run.activateAbility().ok).toBe(true);
    expect(run.state.meter.charge).toBe(0);
    run.state.meter.charge = 29;
    expect(of(playTurn(run), 'meterFull')).toHaveLength(1);
  });

  it('ABL-02 not charged → NOT_CHARGED; while RESOLVING → WRONG_PHASE', () => {
    const run = make({});
    run.state.meter.charge = 9;
    expect(run.activateAbility()).toEqual({ ok: false, error: 'NOT_CHARGED' });
    charge(run);
    run.fire(STRAIGHT_UP);
    expect(run.activateAbility()).toEqual({ ok: false, error: 'WRONG_PHASE' });
  });

  it('ABL-03 Power Shot: the next shot deals triple damage per hit; the following shot is back to normal', () => {
    const run = make({ 2: '. . . S20 . . . . .' });
    charge(run);
    expect(run.activateAbility().ok).toBe(true);
    expect(run.state.pendingAbility).toBe('powerShot');
    const e1 = playTurn(run);
    expect(of(e1, 'abilityActivated')).toEqual([{ t: 'abilityActivated', id: 'powerShot' }]);
    expect(of(e1, 'blockHit')[0]?.hpAfter).toBe(17);
    expect(run.state.pendingAbility).toBeNull();
    expect(of(playTurn(run), 'blockHit')[0]?.hpAfter).toBe(16);
  });

  it('ABL-04 Shockwave clears the lowest two block rows incl. Steel; Bombs explode; others untouched', () => {
    const run = make(
      {
        2: 'S5 . . . . . . . .',
        3: '. . S5 . S5 . . . .',
        4: 'S5 X . B5 . + PM/ . K',
        6: '+ . . . . . . . .',
      },
      { ability: 'shockwave' },
    );
    charge(run);
    expect(run.activateAbility()).toEqual({ ok: true, value: undefined });
    const evs = events(run);
    expect(of(evs, 'abilityActivated')).toEqual([{ t: 'abilityActivated', id: 'shockwave' }]);
    expect(of(evs, 'blockDestroyed').map((e) => [e.row, e.col, e.cause])).toEqual([
      [4, 0, 'shockwave'],
      [4, 1, 'shockwave'],
      [4, 3, 'shockwave'],
      [3, 2, 'shockwave'],
      [3, 4, 'shockwave'],
    ]);
    expect(block(run, 2, 0).hp).toBe(5);
    expect(run.state.meter.charge).toBe(0);
    expect(run.state.phase).toBe('AIMING');
    expect(block(run, 2, 0).hp).toBe(5);
    expect(cell(run, 4, 5).kind).toBe('pickup');
    expect(cell(run, 4, 6).kind).toBe('piece');
    expect(cell(run, 4, 8).kind).toBe('core');
    expect(run.state.stats.damageDealt).toBe(0);
  });

  it('ABL-09 Shockwave while aiming: Bombs explode at once; a Cluster releases nothing', () => {
    const run = make(
      {
        2: '. . . S5 . . . . .',
        3: '. . . B5 . . . . .',
        4: 'C5 . . . . . . . .',
      },
      { ability: 'shockwave' },
    );
    charge(run);
    expect(run.activateAbility().ok).toBe(true);
    const evs = events(run);
    expect(of(evs, 'bombExploded').map((e) => e.blockId)).toEqual([2]);
    expect(of(evs, 'blockDestroyed').find((e) => e.row === 2)?.cause).toBe('bomb');
    expect(cell(run, 2, 3).kind).toBe('empty');
    expect(of(evs, 'bonusBallSpawned')).toEqual([]);
    expect(run.state.balls.some((b) => b.alive)).toBe(false);
    expect(run.state.phase).toBe('AIMING');
  });

  it('ABL-05 / PHY-17 Pierce passes through blocks (once per entry, +1 damage) and reflects off Steel, bumpers, mirrors', () => {
    const run = make(
      {
        2: '. . . X . . . . .',
        5: '. . . S5 . . . . .',
        6: '. . . S5 . . . . .',
        7: '. . . S5 . . . . .',
      },
      { ability: 'pierce' },
    );
    charge(run);
    run.activateAbility();
    const evs = playTurn(run);
    expect(of(evs, 'blockHit').map((e) => e.blockId)).toEqual([4, 3, 2, 2, 3, 4]);
    expect(
      of(evs, 'ballBounced')
        .filter((e) => e.surface === 'block')
        .map((e) => e.entityId),
    ).toEqual([1]);
    for (const r of [6, 7, 8]) expect(block(run, r, 3).hp).toBe(1);

    for (const piece of ['PB', 'PM/']) {
      const p = make(
        { 3: `. . . ${piece} . . . . .`, 6: '. . . S3 . . . . .' },
        { ability: 'pierce' },
      );
      charge(p);
      p.activateAbility();
      const e = playTurn(p);
      expect(
        of(e, 'ballBounced').some((x) => x.surface === (piece === 'PB' ? 'bumper' : 'mirror')),
      ).toBe(true);
    }
  });

  it('ABL-06 activating while armed → ALREADY_ARMED', () => {
    const run = make({});
    charge(run);
    expect(run.activateAbility().ok).toBe(true);
    charge(run);
    expect(run.activateAbility()).toEqual({ ok: false, error: 'ALREADY_ARMED' });
  });

  it('ABL-08 a bought activation skips the meter, keeps the charge and counts abilityBuys', () => {
    const run = make({ 2: '. . . S20 . . . . .' });
    run.state.meter.charge = 4;
    expect(run.activateAbility({ bought: true })).toEqual({ ok: true, value: undefined });
    expect(run.state.meter.charge).toBe(4);
    expect(run.state.abilityBuys).toBe(1);
    expect(run.state.pendingAbility).toBe('powerShot');
    expect(run.activateAbility({ bought: true })).toEqual({ ok: false, error: 'ALREADY_ARMED' });
    run.fire(STRAIGHT_UP);
    expect(run.activateAbility({ bought: true })).toEqual({ ok: false, error: 'WRONG_PHASE' });
    resolve(run);
    // abilityBuys survives a snapshot round trip.
    const snap = run.snapshot();
    expect(snap.abilityBuys).toBe(1);
    expect(restoreRun(snap).state.abilityBuys).toBe(1);
  });

  it('ABL-10 at most MAX_ABILITY_BUYS (5) bought activations per run, then BUY_LIMIT; the meter still works', () => {
    expect(MAX_ABILITY_BUYS).toBe(5);
    const run = make({ 2: '. . . S99 . . . . .' });
    for (let i = 0; i < 5; i++) {
      expect(run.activateAbility({ bought: true }).ok).toBe(true);
      fireAndResolve(run, STRAIGHT_UP);
    }
    expect(run.state.abilityBuys).toBe(5);
    run.state.meter.charge = 0;
    expect(run.activateAbility({ bought: true })).toEqual({ ok: false, error: 'BUY_LIMIT' });
    expect(run.state.pendingAbility).toBeNull();
    expect(run.state.abilityBuys).toBe(5);
    // A full meter still gives its free use.
    run.state.meter.charge = 10 * run.state.ballCount;
    run.state.meterFullEmitted = true;
    expect(run.activateAbility().ok).toBe(true);
  });
});

describe('aim preview through portals (RULE-AIM-04)', () => {
  it('AIM-10 the guide continues from the exit; portalJumps marks the jump', () => {
    const run = make({ 4: '. . . . . . PZ1 . .', 8: '. . . PA1 . . . . .' });
    const p = run.aimPreview(STRAIGHT_UP, 'short');
    expect(p?.points.slice(0, 4)).toEqual([
      { x: 350, y: 1188 },
      { x: 350, y: 888 },
      { x: 650, y: 450 },
      { x: 650, y: 12 },
    ]);
    expect(p?.portalJumps).toEqual([2]);
  });

  it('AIM-10 a tentative portal is followed too', () => {
    const run = make({});
    __testing.setQueue(run, ['portal']);
    expect(
      run.setPlacement({ type: 'portal', entry: { row: 8, col: 3 }, exit: { row: 4, col: 6 } }).ok,
    ).toBe(true);
    const p = run.aimPreview(STRAIGHT_UP, 'long');
    expect(p?.portalJumps).toEqual([2]);
    expect(p?.points[2]).toEqual({ x: 650, y: 450 });
  });
});
