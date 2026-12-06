// Test utilities (Test Plan §3). Test-only: trig is allowed here, never in src/core.
import fc from 'fast-check';
import {
  AIM_TABLE,
  COLS,
  ROWS,
  __testing,
  createRun,
  stateHash,
  type AbilityId,
  type GameEvent,
  type Placement,
  type Run,
  type Vec2,
} from '../../src/core/index';

export { __testing };

export interface ScenarioOpts {
  /** Rows from the top logical row (−offRows) down; each a string of COLS (9) space-separated codes or an array. */
  rows?: readonly (string | readonly string[])[];
  balls?: number;
  launchX?: number;
  seed?: number;
  ability?: AbilityId;
  offRows?: number;
  turn?: number;
  mode?: 'endless' | 'level';
}

/** Build a Run from GDD cell codes (Test Plan §3). Entity ids are assigned row-major from 1. */
export function scenario(o: ScenarioOpts = {}): Run {
  const rows = (o.rows ?? []).map((r) => (typeof r === 'string' ? r.trim().split(/\s+/) : [...r]));
  const seed = o.seed ?? 1;
  const ability = o.ability ?? 'powerShot';
  const mode =
    o.mode === 'level'
      ? {
          kind: 'level' as const,
          level: {
            id: 0,
            seed,
            balls: o.balls ?? 1,
            startRow: 4,
            rows: [],
            pieces: [],
            par3: 1,
            par2: 2,
          },
        }
      : { kind: 'endless' as const };
  return __testing.fromRows(
    { mode, seed, ability },
    {
      rows,
      offRows: o.offRows ?? 0,
      ballCount: o.balls ?? 1,
      launchX: o.launchX ?? 350,
      turn: o.turn ?? 1,
    },
  );
}

export const MAX_RESOLVE_TICKS = 20_000;

/** `fire`, then tick until phase ≠ RESOLVING. Returns the number of ticks. */
export function fireAndResolve(run: Run, dir: Vec2): number {
  const r = run.fire(dir);
  if (!r.ok) throw new Error(`fire failed: ${r.error}`);
  return resolve(run);
}

/** Tick until phase ≠ RESOLVING (cap 20 000 ticks; throws if exceeded). */
export function resolve(run: Run): number {
  let n = 0;
  while (run.state.phase === 'RESOLVING') {
    if (n >= MAX_RESOLVE_TICKS) throw new Error(`still resolving after ${MAX_RESOLVE_TICKS} ticks`);
    run.tick();
    n++;
  }
  return n;
}

/** Tick until `pred` holds; returns the number of ticks taken (throws after `cap`). */
export function ticksUntil(run: Run, pred: (r: Run) => boolean, cap = MAX_RESOLVE_TICKS): number {
  let n = 0;
  while (!pred(run)) {
    if (n >= cap) throw new Error(`predicate not met after ${cap} ticks`);
    run.tick();
    n++;
  }
  return n;
}

/** Drain events into fresh copies (core recycles event objects). */
export function events(run: Run): GameEvent[] {
  const buf: GameEvent[] = [];
  run.drainEvents(buf);
  return buf.map((e) => ({ ...e }));
}

/** Test-only trig helper: angle measured from +x, upward = −y. */
export function dirFromDegrees(deg: number): Vec2 {
  const rad = (deg * Math.PI) / 180;
  return { x: Math.cos(rad), y: -Math.sin(rad) };
}

export const STRAIGHT_UP: Vec2 = { x: 0, y: -1 };

/** Codes of the COLS cells of logical row `row`, without entity ids. */
export function rowCodes(run: Run, row: number): string[] {
  const s = run.state;
  const out: string[] = [];
  for (let c = 0; c < COLS; c++) {
    const cell = s.grid[(row + s.offRows) * COLS + c];
    if (cell === undefined) throw new Error(`row ${row} out of range`);
    if (cell.kind === 'empty') out.push('.');
    else if (cell.kind === 'block') out.push(`S${cell.hp}`);
    else if (cell.kind === 'pickup') out.push('+');
    else if (cell.kind === 'piece' && cell.type === 'bumper') out.push('PB');
    else if (cell.kind === 'piece' && cell.type === 'mirror') out.push(`PM${cell.dir}`);
    else out.push('?');
  }
  return out;
}

/** fast-check arbitraries (Test Plan §3). */
export const arb = {
  seed: fc.integer({ min: 0, max: 0xffffffff }),
  aimIndex: fc.integer({ min: 0, max: AIM_TABLE.length - 1 }),
  /** Valid aims: table entries or free angles in [8°, 172°] at arbitrary length. */
  aim: fc.oneof(
    fc.integer({ min: 0, max: AIM_TABLE.length - 1 }).map((i) => {
      const v = AIM_TABLE[i];
      if (v === undefined) throw new Error('bad index');
      return v;
    }),
    fc
      .tuple(
        fc.double({ min: 8.01, max: 171.99, noNaN: true }),
        fc.double({ min: 0.5, max: 500, noNaN: true }),
      )
      .map(([deg, len]) => {
        const d = dirFromDegrees(deg);
        return { x: d.x * len, y: d.y * len };
      }),
  ),
  /** Board rows 0–10 of squares (hp 1–9) and rings; the danger row (11) left empty. */
  boardRows: fc.array(
    fc.array(
      fc.oneof(
        { weight: 6, arbitrary: fc.constant('.') },
        { weight: 3, arbitrary: fc.integer({ min: 1, max: 9 }).map((n) => `S${n}`) },
        { weight: 1, arbitrary: fc.constant('+') },
      ),
      { minLength: COLS, maxLength: COLS },
    ),
    { minLength: ROWS - 1, maxLength: ROWS - 1 },
  ),
  /** Board rows 0–10 of squares, rings, bumpers and mirrors; the danger row left empty. */
  pieceBoardRows: fc.array(
    fc.array(
      fc.oneof(
        { weight: 6, arbitrary: fc.constant('.') },
        { weight: 3, arbitrary: fc.integer({ min: 1, max: 9 }).map((n) => `S${n}`) },
        { weight: 1, arbitrary: fc.constant('+') },
        { weight: 1, arbitrary: fc.constant('PB') },
        { weight: 1, arbitrary: fc.constantFrom('PM/', 'PM\\') },
      ),
      { minLength: COLS, maxLength: COLS },
    ),
    { minLength: ROWS - 1, maxLength: ROWS - 1 },
  ),
};

/** Golden replay file (Test Plan §4.16). */
export interface GoldenReplay {
  id: string;
  seed: number;
  /** AIM_TABLE indices, one per turn. */
  aims: number[];
  /** stateHash after each resolved turn. */
  hashes: string[];
  final: { phase: string; turn: number };
}

/** Run a golden script and collect per-turn hashes. */
export function replay(file: Pick<GoldenReplay, 'seed' | 'aims'>): Omit<GoldenReplay, 'id'> {
  const run = createRun({ mode: { kind: 'endless' }, seed: file.seed, ability: 'powerShot' });
  const hashes: string[] = [];
  const aims: number[] = [];
  for (const i of file.aims) {
    if (run.state.phase !== 'AIMING') break;
    const dir = AIM_TABLE[i];
    if (dir === undefined) throw new Error(`bad aim index ${i}`);
    fireAndResolve(run, dir);
    aims.push(i);
    hashes.push(stateHash(run));
  }
  return { seed: file.seed, aims, hashes, final: { phase: run.state.phase, turn: run.state.turn } };
}

/** One scripted turn of a golden replay with pieces and abilities (GLD-02/04/05). */
export interface GoldenMove {
  /** AIM_TABLE index. */
  aim: number;
  placement: Placement | null;
  ability: boolean;
}

export interface GoldenMovesReplay {
  id: string;
  seed: number;
  ability: AbilityId;
  moves: GoldenMove[];
  /** stateHash after each resolved turn. */
  hashes: string[];
  final: { phase: string; turn: number };
}

/** Play scripted moves (ability, placement, aim) and collect per-turn hashes. */
export function replayMoves(
  file: Pick<GoldenMovesReplay, 'seed' | 'ability' | 'moves'>,
): Pick<GoldenMovesReplay, 'hashes' | 'final'> {
  const run = createRun({ mode: { kind: 'endless' }, seed: file.seed, ability: file.ability });
  const hashes: string[] = [];
  for (const m of file.moves) {
    if (run.state.phase !== 'AIMING') break;
    if (m.ability) {
      const r = run.activateAbility();
      if (!r.ok) throw new Error(`turn ${run.state.turn}: ability ${r.error}`);
    }
    if (m.placement) {
      const r = run.setPlacement(m.placement);
      if (!r.ok) throw new Error(`turn ${run.state.turn}: placement ${r.error}`);
    }
    const dir = AIM_TABLE[m.aim];
    if (dir === undefined) throw new Error(`bad aim index ${m.aim}`);
    fireAndResolve(run, dir);
    hashes.push(stateHash(run));
  }
  return { hashes, final: { phase: run.state.phase, turn: run.state.turn } };
}
