// Bot v1 (Roadmap M4, Tech Spec §9 step 2 in its Endless form): each turn it tries a few placements of
// the active piece × a fan of aims on cloned runs, plays each turn out headlessly, and keeps the best.
// Deterministic: no randomness, candidates are enumerated in a fixed order and ties keep the first.
import {
  ABILITY_CHARGE_PER_BALL,
  AIM_TABLE,
  COLS,
  ROWS,
  restoreRun,
  type Cellref,
  type Placement,
  type Run,
  type RunSnapshot,
} from '../src/core/index.ts';

export interface BotOptions {
  /** AIM_TABLE indices to try (default: every 12th entry). */
  aims?: readonly number[];
  /** Candidate cells per piece (default 4). */
  cells?: number;
  /** Always place when any placement is legal (GLD-05). */
  forcePlacement?: boolean;
  /** Activate the ability whenever the meter is full (default true). */
  useAbility?: boolean;
  /** Tick cap per simulated turn (the real hard cap is 10 800). */
  tickCap?: number;
  /** Balls fired in each trial (all balls fly the same path at first, so a few rank aims well). */
  trialBalls?: number;
}

export interface BotMove {
  aim: number;
  placement: Placement | null;
  ability: boolean;
}

const DEFAULT_AIMS: number[] = [];
for (let i = 4; i < AIM_TABLE.length; i += 12) DEFAULT_AIMS.push(i);

function emptyAt(run: Run, c: Cellref): boolean {
  const s = run.state;
  return s.grid[(c.row + s.offRows) * COLS + c.col]?.kind === 'empty';
}

/** Lowest on-board row holding a lethal block, or -1. */
function lowestLethalRow(run: Run): number {
  const s = run.state;
  for (let r = ROWS - 1; r >= 0; r--)
    for (let c = 0; c < COLS; c++) {
      const cell = s.grid[(r + s.offRows) * COLS + c];
      if (cell?.kind === 'block' && cell.type !== 'steel') return r;
    }
  return -1;
}

/** Candidate cells: empty cells just below the lowest blocks, spread across columns. */
function candidateCells(run: Run, n: number): Cellref[] {
  const out: Cellref[] = [];
  const low = Math.max(lowestLethalRow(run), 1);
  const minRow = run.config.mode.kind === 'endless' ? 1 : 0;
  const launchCol = Math.min(COLS - 1, Math.floor(run.state.launchX / 100));
  const order = [launchCol];
  for (let d = 1; d < COLS; d++) {
    if (launchCol - d >= 0) order.push(launchCol - d);
    if (launchCol + d < COLS) order.push(launchCol + d);
  }
  for (let row = Math.min(low + 1, ROWS - 2); row >= minRow && out.length < n; row--) {
    for (let k = 0; k < order.length && out.length < n; k += 2) {
      const c = { row, col: order[k] as number };
      if (emptyAt(run, c)) out.push(c);
    }
  }
  return out;
}

function placements(run: Run, cells: number): Placement[] {
  const type = run.pieceQueue()[0];
  if (type === undefined) return [];
  const at = candidateCells(run, cells);
  const out: Placement[] = [];
  if (type === 'portal') {
    // Entry low near the launch column, exit high in the emptiest column above the blocks.
    const exits = candidateCells(run, cells + 1).filter((c) => c.row <= 4);
    for (const entry of at.slice(0, 2)) {
      const exit = exits.find((e) => e.row !== entry.row || e.col !== entry.col);
      const lowEntry = { row: ROWS - 3, col: entry.col };
      if (exit && emptyAt(run, lowEntry)) out.push({ type, entry: lowEntry, exit });
      if (exit) out.push({ type, entry, exit });
    }
    return out;
  }
  for (const c of at) {
    if (type === 'mirror') {
      out.push({ type, at: c, dir: '/' }, { type, at: c, dir: '\\' });
    } else out.push({ type, at: c });
  }
  return out;
}

/** Score of a finished simulated turn (higher is better). */
function score(before: Run, after: Run): number {
  const s = after.state;
  const balls = before.state.ballCount;
  if (s.phase === 'LOST') return -1e9;
  let danger = 0;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const cell = s.grid[(r + s.offRows) * COLS + c];
      if (cell?.kind !== 'block' || cell.type === 'steel') continue;
      // HP measured in turns' worth of damage, weighted steeply toward the kill row.
      danger += (cell.hp / balls) * 2 ** (r - 4);
    }
  const b = before.state;
  return (
    40 * (s.ballCount - b.ballCount) +
    3 * (s.stats.blocksDestroyed - b.stats.blocksDestroyed) +
    0.05 * (s.stats.damageDealt - b.stats.damageDealt) +
    2 * (s.coinsThisRun - b.coinsThisRun) -
    danger
  );
}

function simulate(
  snap: RunSnapshot,
  before: Run,
  move: BotMove,
  tickCap: number,
  trialBalls: number,
): number {
  const run = restoreRun(snap);
  const full = run.state.ballCount;
  if (full > trialBalls) {
    run.state.ballCount = trialBalls;
    // Keep the meter's notion of "full" (cap = 20 × ballCount) as in the real run.
    if (move.ability) run.state.meter.charge = ABILITY_CHARGE_PER_BALL * trialBalls;
  }
  if (move.ability && !run.activateAbility().ok) return -Infinity;
  if (move.placement && !run.setPlacement(move.placement).ok) return -Infinity;
  const dir = AIM_TABLE[move.aim];
  if (dir === undefined || !run.fire(dir).ok) return -Infinity;
  let n = 0;
  while (run.state.phase === 'RESOLVING') {
    if (n++ >= tickCap) {
      if (!run.recall().ok) run.tick();
      continue;
    }
    run.tick();
  }
  run.state.ballCount += full - Math.min(full, trialBalls);
  return score(before, run);
}

/** Choose this turn's move (AIMING only). */
export function botMove(run: Run, o: BotOptions = {}): BotMove {
  const aims = o.aims ?? DEFAULT_AIMS;
  const tickCap = o.tickCap ?? 3000;
  const ability =
    (o.useAbility ?? true) &&
    run.state.pendingAbility === null &&
    run.state.meter.charge >= ABILITY_CHARGE_PER_BALL * run.state.ballCount;
  const snap = run.snapshot();
  const plans: (Placement | null)[] = placements(run, o.cells ?? 4);
  if (!o.forcePlacement || plans.length === 0) plans.unshift(null);
  let best: BotMove = { aim: 164, placement: null, ability };
  let bestScore = -Infinity;
  for (const placement of plans) {
    for (const aim of aims) {
      const move = { aim, placement, ability };
      const sc = simulate(snap, run, move, tickCap, o.trialBalls ?? 8);
      if (sc > bestScore) {
        bestScore = sc;
        best = move;
      }
    }
  }
  return best;
}

/** Apply a move to the real run and resolve the turn. */
export function playMove(run: Run, m: BotMove): void {
  if (m.ability) run.activateAbility();
  if (m.placement) run.setPlacement(m.placement);
  const dir = AIM_TABLE[m.aim];
  if (dir === undefined) throw new Error(`bad aim ${m.aim}`);
  const r = run.fire(dir);
  if (!r.ok) throw new Error(`fire failed: ${r.error}`);
  while (run.state.phase === 'RESOLVING') run.tick();
}
