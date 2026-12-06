// Level bot (Tech Spec §9 step 2): each turn it tries {no placement} ∪ {active piece × candidate
// cells × orientations}, each crossed with a fan of aims plus aims at the Core and the cells around
// it, on restored clones, plays each turn out headlessly and keeps the best. A shot that sinks the
// Core wins outright. Deterministic: fixed candidate order, ties keep the first. No trig (DET rules).
import {
  AIM_TABLE,
  CELL,
  COLS,
  LAUNCH_Y,
  ROWS,
  createRun,
  restoreRun,
  type Cell,
  type Cellref,
  type LevelDef,
  type Placement,
  type Run,
  type RunSnapshot,
} from '../../src/core/index.ts';
import type { BotMove } from '../bot.ts';

export type { BotMove };

export interface SolveOptions {
  /** AIM_TABLE indices of the base fan (default: every 7th entry). */
  aims?: readonly number[];
  /** Candidate cells for the active piece (default 6). */
  cells?: number;
  /** Balls fired in each trial (default 4; the real move fires every ball). */
  trialBalls?: number;
  /** Tick cap per trial turn before recalling (default 2400). */
  tickCap?: number;
  /** Give up after this many turns (default 40). */
  maxTurns?: number;
}

export interface Solution {
  won: boolean;
  /** Turns used when won; otherwise the turn it lost on or gave up at. */
  turns: number;
  moves: BotMove[];
}

const BASE_AIMS: number[] = [];
for (let i = 0; i < AIM_TABLE.length; i += 7) BASE_AIMS.push(i);

/** Position of the level Core (logical row, may be negative while hidden). */
export function corePos(run: Run): Cellref | null {
  const s = run.state;
  for (let i = 0; i < s.grid.length; i++) {
    const c = s.grid[i] as Cell;
    if (c.kind === 'core' && !c.golden)
      return { row: Math.floor(i / COLS) - s.offRows, col: i % COLS };
  }
  return null;
}

const cellAt = (run: Run, r: number, c: number): Cell | undefined =>
  run.state.grid[(r + run.state.offRows) * COLS + c];

/** AIM_TABLE index whose direction is closest to (dx, dy) (largest dot product), or -1. */
export function nearestAim(dx: number, dy: number): number {
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return -1;
  let best = -1;
  let bestDot = -Infinity;
  for (let i = 0; i < AIM_TABLE.length; i++) {
    const a = AIM_TABLE[i] as { x: number; y: number };
    const d = (a.x * dx + a.y * dy) / len;
    if (d > bestDot) {
      bestDot = d;
      best = i;
    }
  }
  return best;
}

/** The base fan plus aims at the Core and its open neighbours (deduplicated, ascending). */
function aimsFor(run: Run, base: readonly number[]): number[] {
  const set = new Set(base);
  const core = corePos(run);
  if (core !== null && core.row >= 0) {
    const x0 = run.state.launchX;
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        const r = core.row + dr;
        const c = core.col + dc;
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
        const k = nearestAim(c * CELL + CELL / 2 - x0, r * CELL + CELL / 2 - LAUNCH_Y);
        if (k >= 0) set.add(k);
      }
  }
  return [...set].sort((a, b) => a - b);
}

/** Empty placeable cells ranked by distance to the Core (or the board middle while it hides). */
function candidateCells(run: Run, n: number): Cellref[] {
  const core = corePos(run);
  const tr = core === null ? 2 : Math.max(core.row, 0);
  const tc = core === null ? 4 : core.col;
  const all: { at: Cellref; d: number }[] = [];
  for (let r = 0; r <= ROWS - 2; r++)
    for (let c = 0; c < COLS; c++) {
      if (cellAt(run, r, c)?.kind !== 'empty') continue;
      const d = (r - tr) * (r - tr) + (c - tc) * (c - tc);
      if (d === 0) continue;
      all.push({ at: { row: r, col: c }, d: d * 100 + r * COLS + c });
    }
  all.sort((a, b) => a.d - b.d);
  // Half near the Core, half spread low on the board (to redirect balls up toward it).
  const near = all.slice(0, Math.ceil(n / 2)).map((x) => x.at);
  const low: Cellref[] = [];
  for (let r = ROWS - 3; r >= 5 && low.length < Math.floor(n / 2); r--)
    for (const c of [tc, 1, 7, 4]) {
      if (low.length >= Math.floor(n / 2)) break;
      if (cellAt(run, r, c)?.kind !== 'empty') continue;
      if (
        near.some((x) => x.row === r && x.col === c) ||
        low.some((x) => x.row === r && x.col === c)
      )
        continue;
      low.push({ row: r, col: c });
    }
  return [...near, ...low];
}

function placements(run: Run, n: number): Placement[] {
  const type = run.pieceQueue()[0];
  if (type === undefined) return [];
  const at = candidateCells(run, n);
  const out: Placement[] = [];
  if (type === 'portal') {
    // Entry low on the board, exit next to the Core.
    const lows = at.filter((c) => c.row >= 6);
    const highs = at.filter((c) => c.row < 6);
    for (const entry of lows.length > 0 ? lows : [{ row: ROWS - 3, col: 4 }])
      for (const exit of highs.slice(0, 3))
        if (cellAt(run, entry.row, entry.col)?.kind === 'empty') out.push({ type, entry, exit });
    return out;
  }
  for (const c of at) {
    if (type === 'mirror') out.push({ type, at: c, dir: '/' }, { type, at: c, dir: '\\' });
    else out.push({ type, at: c });
  }
  return out;
}

/** Lethal HP near the bottom (rows ≥ 7), steeply weighted toward the kill row. */
function danger(run: Run): number {
  let d = 0;
  for (let r = 7; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const cell = cellAt(run, r, c);
      if (cell?.kind === 'block' && cell.type !== 'steel') d += cell.hp * 2 ** (r - 7);
    }
  return d;
}

/** HP of blocks within two cells of the Core (the walls to break). */
function wallHp(run: Run, core: Cellref | null): number {
  if (core === null) return 0;
  let hp = 0;
  for (let r = core.row - 2; r <= core.row + 2; r++)
    for (let c = core.col - 2; c <= core.col + 2; c++) {
      if (r < -run.state.offRows || r >= ROWS || c < 0 || c >= COLS) continue;
      const cell = cellAt(run, r, c);
      if (cell?.kind === 'block' && cell.type !== 'steel') hp += cell.hp;
    }
  return hp;
}

interface Trial {
  score: number;
  won: boolean;
}

function simulate(
  snap: RunSnapshot,
  level: LevelDef,
  move: BotMove,
  o: Required<SolveOptions>,
): Trial {
  const run = restoreRun(snap, () => level);
  run.state.ballCount = Math.min(run.state.ballCount, o.trialBalls);
  if (move.placement && !run.setPlacement(move.placement).ok)
    return { score: -Infinity, won: false };
  const dir = AIM_TABLE[move.aim];
  if (dir === undefined || !run.fire(dir).ok) return { score: -Infinity, won: false };
  const core = corePos(run);
  const cx = core === null ? 0 : core.col * CELL + CELL / 2;
  const cy = core === null ? 0 : core.row * CELL + CELL / 2;
  let minD2 = Infinity;
  let n = 0;
  const wall0 = wallHp(run, core);
  const danger0 = danger(run);
  while (run.state.phase === 'RESOLVING') {
    if (n++ >= o.tickCap) {
      if (!run.recall().ok) run.tick();
      continue;
    }
    run.tick();
    if (core !== null && core.row >= 0)
      for (const b of run.state.balls) {
        if (!b.alive) continue;
        const d2 = (b.x - cx) * (b.x - cx) + (b.y - cy) * (b.y - cy);
        if (d2 < minD2) minD2 = d2;
      }
  }
  const s = run.state;
  if (s.phase === 'WON') return { score: 1e6 - n, won: true };
  if (s.phase === 'LOST') return { score: -1e5, won: false };
  const minD = minD2 === Infinity ? 1000 : Math.sqrt(minD2);
  const score =
    -minD +
    3 * (wall0 - wallHp(run, corePos(run))) +
    2 * (danger0 - danger(run)) +
    0.2 * s.stats.damageDealt -
    // Prefer keeping pieces for later unless they help now.
    (move.placement ? 5 : 0);
  return { score, won: false };
}

function full(o: SolveOptions): Required<SolveOptions> {
  return {
    aims: o.aims ?? BASE_AIMS,
    cells: o.cells ?? 6,
    trialBalls: o.trialBalls ?? 4,
    tickCap: o.tickCap ?? 2400,
    maxTurns: o.maxTurns ?? 40,
  };
}

/** Choose this turn's move (AIMING only). */
export function levelBotMove(run: Run, level: LevelDef, opts: SolveOptions = {}): BotMove {
  const o = full(opts);
  const snap = run.snapshot();
  const plans: (Placement | null)[] = [null, ...placements(run, o.cells)];
  const aims = aimsFor(run, o.aims);
  let best: BotMove = { aim: 164, placement: null, ability: false };
  let bestScore = -Infinity;
  for (const placement of plans)
    for (const aim of aims) {
      const move = { aim, placement, ability: false };
      const t = simulate(snap, level, move, o);
      if (t.score > bestScore) {
        bestScore = t.score;
        best = move;
        if (t.won) return best; // plans without a piece come first
      }
    }
  return best;
}

/** Apply a move and resolve the turn. */
export function playLevelMove(run: Run, m: BotMove): void {
  if (m.placement && !run.setPlacement(m.placement).ok) throw new Error('illegal placement');
  const dir = AIM_TABLE[m.aim];
  if (dir === undefined) throw new Error(`bad aim ${m.aim}`);
  const r = run.fire(dir);
  if (!r.ok) throw new Error(`fire failed: ${r.error}`);
  while (run.state.phase === 'RESOLVING') run.tick();
}

/** Play a level with the bot until WON, LOST or maxTurns. `giveUpAfter` stops early. */
export function solveLevel(
  level: LevelDef,
  opts: SolveOptions & { giveUpAfter?: number } = {},
): Solution {
  const o = full(opts);
  const run = createRun({ mode: { kind: 'level', level }, seed: level.seed, ability: 'powerShot' });
  const moves: BotMove[] = [];
  const cap = Math.min(o.maxTurns, opts.giveUpAfter ?? o.maxTurns);
  while (run.state.phase === 'AIMING' && run.state.turn <= cap) {
    const m = levelBotMove(run, level, o);
    moves.push(m);
    playLevelMove(run, m);
  }
  const won = run.state.phase === 'WON';
  return { won, turns: won ? run.state.turn : Math.min(run.state.turn, cap), moves };
}

/** Replay recorded moves (BAL-02/04, GLD-03). */
export function replaySolution(level: LevelDef, moves: readonly BotMove[]): Run {
  const run = createRun({ mode: { kind: 'level', level }, seed: level.seed, ability: 'powerShot' });
  for (const m of moves) {
    if (run.state.phase !== 'AIMING') break;
    playLevelMove(run, m);
  }
  return run;
}
