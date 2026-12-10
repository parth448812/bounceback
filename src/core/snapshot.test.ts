import { describe, expect, it } from 'vitest';
import { fireAndResolve, scenario, __testing } from '../../tests/support/index';
import {
  AIM_TABLE,
  createRun,
  restoreRun,
  SnapshotError,
  stateHash,
  type Run,
  type RunSnapshot,
} from './index';

const AIMS = [164, 30, 290, 120, 210, 60, 250, 164, 5, 323, 99, 180];

function play(run: Run, aims: number[]): string[] {
  const out: string[] = [];
  for (const i of aims) {
    if (run.state.phase !== 'AIMING') break;
    fireAndResolve(run, AIM_TABLE[i] ?? { x: 0, y: -1 });
    out.push(stateHash(run));
  }
  return out;
}

/** Place the active piece on the first empty cell of `row` (if any), then fire. */
function playWithPieces(run: Run, aims: number[], row = 7): string[] {
  const out: string[] = [];
  for (const i of aims) {
    if (run.state.phase !== 'AIMING') break;
    const active = run.pieceQueue()[0];
    for (let col = 0; col < 9; col++) {
      const c = run.state.grid[(row + run.state.offRows) * 9 + col];
      if (c?.kind !== 'empty') continue;
      const at = { row, col };
      run.setPlacement(
        active === 'mirror'
          ? { type: 'mirror', at, dir: i % 2 === 0 ? '/' : '\\' }
          : { type: 'bumper', at },
      );
      break;
    }
    fireAndResolve(run, AIM_TABLE[i] ?? { x: 0, y: -1 });
    out.push(stateHash(run));
  }
  return out;
}

function ids(run: Run): number[] {
  return run.state.grid.map((c) => (c.kind === 'empty' ? 0 : c.id));
}

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    if (e instanceof SnapshotError) return e.code;
    throw e;
  }
  return 'NO_THROW';
}

describe('snapshots (Tech Spec §6.1)', () => {
  it('SNP-01 restoreRun(snapshot()) keeps the hash, every entity id and nextEntityId', () => {
    const run = createRun({ mode: { kind: 'endless' }, seed: 11, ability: 'powerShot' });
    play(run, AIMS.slice(0, 3));
    const snap = run.snapshot();
    expect(snap.v).toBe(3);
    expect(snap.hash).toBe(stateHash(run));
    const json = JSON.parse(JSON.stringify(snap)) as RunSnapshot;
    const back = restoreRun(json);
    expect(stateHash(back)).toBe(stateHash(run));
    expect(ids(back)).toEqual(ids(run));
    expect(back.state.nextEntityId).toBe(run.state.nextEntityId);
    expect(snap.grid.some((c) => /^S\d+\/\d+#\d+$/.test(c))).toBe(true);
    expect(snap.grid.some((c) => /^\+#\d+$/.test(c))).toBe(true);
  });

  it('SNP-02 snapshot at turn 5 → restore → same inputs → identical per-turn hashes', () => {
    const a = createRun({ mode: { kind: 'endless' }, seed: 5, ability: 'powerShot' });
    play(a, AIMS.slice(0, 4));
    expect(a.state.turn).toBe(5);
    const b = restoreRun(a.snapshot());
    expect(play(b, AIMS.slice(4))).toEqual(play(a, AIMS.slice(4)));
  });

  it('SNP-02 with pieces: queue/bag continuity and committed pieces survive restore', () => {
    const a = createRun({ mode: { kind: 'endless' }, seed: 8, ability: 'powerShot' });
    playWithPieces(a, AIMS.slice(0, 4));
    expect(a.state.stats.piecesPlaced).toBe(4);
    const snap = a.snapshot();
    expect(snap.grid.some((c) => /^P(B|M[/\\\\])#\d+$/.test(c))).toBe(true);
    const b = restoreRun(JSON.parse(JSON.stringify(snap)) as RunSnapshot);
    expect(b.pieceQueue()).toEqual(a.pieceQueue());
    expect(playWithPieces(b, AIMS.slice(4))).toEqual(playWithPieces(a, AIMS.slice(4)));
  });

  it('SNP-05 a tentative placement is not in the snapshot; after restore tentative = null', () => {
    const run = scenario({ seed: 3 });
    __testing.setQueue(run, ['bumper', 'mirror']);
    const plain = run.snapshot();
    expect(run.setPlacement({ type: 'bumper', at: { row: 4, col: 4 } }).ok).toBe(true);
    const withTentative = run.snapshot();
    expect(withTentative).toEqual(plain);
    expect(JSON.stringify(withTentative)).not.toContain('tentative');
    const back = restoreRun(withTentative);
    expect(back.state.pieces.tentative).toBeNull();
    expect(back.pieceQueue()).toEqual(['bumper', 'mirror']);
  });

  it('SNP-03 a tampered snapshot → HASH_MISMATCH', () => {
    const run = createRun({ mode: { kind: 'endless' }, seed: 3, ability: 'powerShot' });
    const snap = run.snapshot();
    expect(code(() => restoreRun({ ...snap, ballCount: snap.ballCount + 1 }))).toBe(
      'HASH_MISMATCH',
    );
    expect(code(() => restoreRun({ ...snap, rngBoard: [1, 2, 3, 4] }))).toBe('HASH_MISMATCH');
    const grid = snap.grid.slice();
    const i = grid.findIndex((c) => c.startsWith('S'));
    grid[i] = (grid[i] ?? '').replace(/^S(\d+)/, (_, n: string) => `S${Number(n) + 1}`);
    expect(code(() => restoreRun({ ...snap, grid }))).toBe('HASH_MISMATCH');
  });

  it('SNP-04 an unknown version → VERSION; a level snapshot without its level → UNKNOWN_LEVEL', () => {
    const snap = createRun({ mode: { kind: 'endless' }, seed: 3, ability: 'pierce' }).snapshot();
    expect(code(() => restoreRun({ ...snap, v: 2 } as unknown as RunSnapshot))).toBe('VERSION');
    expect(code(() => restoreRun({ ...snap, config: { mode: 'level', levelId: 4 } }))).toBe(
      'UNKNOWN_LEVEL',
    );
  });

  it('SNP-04 a grid of the wrong length (older board size) → VERSION', () => {
    const snap = createRun({ mode: { kind: 'endless' }, seed: 3, ability: 'pierce' }).snapshot();
    const old = { ...snap, grid: snap.grid.slice(0, 70) };
    expect(code(() => restoreRun(old))).toBe('VERSION');
    expect(code(() => restoreRun({ ...snap, grid: [...snap.grid, '.'] }))).toBe('VERSION');
  });

  it('SNP-01 a scenario board with hidden rows round-trips', () => {
    const run = scenario({
      offRows: 2,
      rows: ['S3 . . . . . . . .', '. + . . . . . . .', '. . S7 . . . . . .'],
      balls: 4,
      launchX: 99,
    });
    const back = restoreRun(run.snapshot());
    expect(stateHash(back)).toBe(stateHash(run));
    expect(back.state.offRows).toBe(2);
    expect(back.state.launchX).toBe(99);
  });

  it('SNP-04 snapshot() outside AIMING throws WRONG_PHASE', () => {
    const run = scenario({
      rows: [
        '. . . . . . . . .',
        '. . . . . . . . .',
        '. . . . . . . . .',
        '. . . . . . . . .',
        '. . . . . . . . .',
        '. . . . . . . . .',
        '. . . . . . . . .',
        '. . . . . . . . .',
        '. . . . . . . . .',
        '. . . . . . . . .',
        '. . . . . . . . .',
        'S1 . . . . . . . .',
      ],
    });
    fireAndResolve(run, { x: 0, y: -1 });
    expect(run.state.phase).toBe('LOST');
    expect(code(() => run.snapshot())).toBe('WRONG_PHASE');
  });
});

describe('snapshot range checks (QA-T1-06)', () => {
  /** A hash-valid snapshot of a run whose state was edited by `edit` (the hash is computable). */
  function forged(edit: (r: Run) => void, cfg?: Parameters<typeof scenario>[0]): RunSnapshot {
    const run = scenario({ rows: ['S3 . PA1 . . . . . .', '. . . . PZ1 . . . .'], ...cfg });
    run.state.pieces.nextPortalPair = 2;
    edit(run);
    return run.snapshot();
  }
  const bad = (edit: (r: Run) => void): string => code(() => restoreRun(forged(edit)));

  it('SNP-06 out-of-range fields in a hash-valid snapshot → RANGE', () => {
    expect(code(() => restoreRun(forged(() => undefined)))).toBe('NO_THROW');
    const s = (r: Run) => r.state as unknown as Record<string, unknown>;
    const cases: [string, (r: Run) => void][] = [
      ['ballCount huge', (r) => (r.state.ballCount = 2_000_000)],
      ['ballCount 0', (r) => (r.state.ballCount = 0)],
      ['ballCount fraction', (r) => (r.state.ballCount = 1.5)],
      ['launchX left of the wall', (r) => (r.state.launchX = -5000)],
      ['launchX NaN', (r) => (r.state.launchX = Number.NaN)],
      ['turn 0', (r) => (r.state.turn = 0)],
      ['meter negative', (r) => (r.state.meter.charge = -50)],
      ['meter over cap', (r) => (r.state.meter.charge = 11)],
      ['armed ability not the run’s', (r) => (r.state.pendingAbility = 'pierce')],
      ['unknown piece', (r) => (r.state.pieces.queue = ['bogus' as never])],
      ['bagPos past the bag', (r) => (r.state.pieces.bagPos = r.state.pieces.bag.length + 1)],
      ['portal pair reused', (r) => (r.state.pieces.nextPortalPair = 1)],
      ['entity id reused', (r) => (r.state.nextEntityId = 2)],
      ['negative coins', (r) => (r.state.coinsThisRun = -1)],
      ['negative buys', (r) => (r.state.abilityBuys = -1)],
      ['negative revives', (r) => (r.state.revives = -1)],
      ['negative stats', (r) => (r.state.stats.blocksDestroyed = -3)],
      ['rng state short', (r) => (s(r).rngBoard = [1, 2, 3])],
      ['rng state not u32', (r) => (r.state.rngPieces[0] = -1)],
    ];
    for (const [name, edit] of cases) expect(bad(edit), name).toBe('RANGE');
  });
});
