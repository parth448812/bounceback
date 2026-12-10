// END_TURN (GDD RULE-TURN-03, Tech Spec §5.5).
import {
  ABILITY_CHARGE_PER_BALL,
  COLS,
  ENDLESS_SPAWN_ROW,
  REVIVE_FIRST_ROW,
  ROWS,
} from '../balance';
import { EMPTY } from '../board/grid';
import { spawnRow } from '../board/spawn';
import type { EventBuffer } from '../events';
import type { BlockCell, LoseReason, RunConfig, RunState } from '../types';

export interface TurnHost {
  readonly config: RunConfig;
  readonly state: RunState;
  readonly events: EventBuffer;
}

export function endTurn(h: TurnHost, recalled: boolean): void {
  const s = h.state;
  const ev = h.events;

  // (1) Lasers that fired leave; the rest re-arm.
  for (let i = 0; i < s.grid.length; i++) {
    const c = s.grid[i];
    if (c?.kind === 'pickup' && c.type !== 'ring' && c.type !== 'coin') {
      if (c.firedThisTurn) s.grid[i] = EMPTY;
    }
  }

  // (2) Moving blocks (on-board rows only, RULE-BOARD-07).
  moveBlocks(s);

  // (3) Advance: resolve anything still in row 11 (hand-built states only), shift (or reveal a
  // hidden row), then resolve what just reached row 11 and empty it (kill row, RULE-BOARD-02).
  const bottom = (ROWS - 1 + s.offRows) * COLS;
  pairsGone.length = 0;
  let lose = resolveBottom(s, ev, bottom);
  if (s.offRows > 0) {
    s.grid.length -= COLS;
    s.offRows--;
  } else {
    for (let i = s.grid.length - 1; i >= COLS; i--) s.grid[i] = s.grid[i - COLS] ?? EMPTY;
    for (let c = 0; c < COLS; c++) s.grid[c] = EMPTY;
  }
  const killRow = (ROWS - 1 + s.offRows) * COLS;
  lose = worse(lose, resolveBottom(s, ev, killRow));
  // On a loss the killer stays visible in row 11; otherwise the kill row is emptied.
  if (lose === null) for (let c = 0; c < COLS; c++) s.grid[killRow + c] = EMPTY;
  // A portal that left takes its partner with it (GDD §5.1).
  if (pairsGone.length > 0) {
    for (let i = 0; i < s.grid.length; i++) {
      const c = s.grid[i];
      if (c?.kind === 'piece' && (c.type === 'portalEntry' || c.type === 'portalExit'))
        if (pairsGone.includes(c.pair)) s.grid[i] = EMPTY;
    }
  }

  // (4) Lose check ('crushed' wins over 'coreLost').
  if (lose !== null) {
    s.phase = 'LOST';
    s.loseReason = lose;
    ev.lost(s.turn, lose);
    return;
  }
  finishTurn(h, recalled);
}

/**
 * Continue after an Endless loss (RULE-END-06): remove everything in rows 9–11 (no bomb blasts or
 * bonus balls), then finish the lost turn from step (5) as if it had survived.
 */
export function reviveTurn(h: TurnHost): void {
  const s = h.state;
  s.phase = 'RESOLVING';
  s.loseReason = null;
  h.events.revived(s.turn);
  for (let r = REVIVE_FIRST_ROW; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const at = (r + s.offRows) * COLS + c;
      const cell = s.grid[at];
      if (cell === undefined || cell.kind === 'empty') continue;
      if (cell.kind === 'block') h.events.blockDestroyed(cell.id, r, c, cell.type, 'revive');
      if (cell.kind === 'piece' && (cell.type === 'portalEntry' || cell.type === 'portalExit'))
        removePair(s, cell.pair);
      s.grid[at] = EMPTY;
    }
  }
  s.revives++;
  finishTurn(h, false);
}

function removePair(s: RunState, pair: number): void {
  for (let i = 0; i < s.grid.length; i++) {
    const c = s.grid[i];
    if (c?.kind === 'piece' && (c.type === 'portalEntry' || c.type === 'portalExit'))
      if (c.pair === pair) s.grid[i] = EMPTY;
  }
}

/** END_TURN steps (5)–(9). */
function finishTurn(h: TurnHost, recalled: boolean): void {
  const s = h.state;
  const ev = h.events;
  // (5) Endless spawns the next turn's row into row 1; row 0 stays empty (RULE-END-02).
  const endless = h.config.mode.kind === 'endless';
  if (endless)
    s.nextEntityId = spawnRow(
      s.turn + 1,
      s.rngBoard,
      s.grid,
      (s.offRows + ENDLESS_SPAWN_ROW) * COLS,
      s.nextEntityId,
    );

  // (6)–(8)
  s.ballCount += s.ballsGainedThisTurn;
  s.ballsGainedThisTurn = 0;
  s.launchX = s.nextLaunchX ?? s.launchX;
  const ended = s.turn;
  s.turn++;
  s.turbo = false;
  if (s.meter.charge < ABILITY_CHARGE_PER_BALL * s.ballCount) s.meterFullEmitted = false;
  s.turnTick = 0;
  s.ballsToLaunch = 0;
  s.launchCooldown = 0;
  s.aimDir = null;
  s.nextLaunchX = null;
  s.activeShot.damage = 1;
  s.activeShot.pierce = false;
  s.splitGains.length = 0;
  s.phase = 'AIMING';
  ev.turnEnded(ended, recalled);
  ev.rowsAdvanced();
  if (endless) ev.rowSpawned(s.turn);
}

const pairsGone: number[] = [];

function worse(a: LoseReason | null, b: LoseReason | null): LoseReason | null {
  if (a === 'crushed' || b === 'crushed') return 'crushed';
  return a ?? b;
}

/** GDD §5.1 for the COLS cells of the bottom row starting at `at`. Returns the loss, if any. */
function resolveBottom(s: RunState, ev: EventBuffer, at: number): LoseReason | null {
  let lose: LoseReason | null = null;
  for (let c = 0; c < COLS; c++) {
    const cell = s.grid[at + c];
    if (cell === undefined) continue;
    if (cell.kind === 'block') {
      if (cell.type !== 'steel') lose = 'crushed';
    } else if (cell.kind === 'core') {
      if (!cell.golden) lose = worse(lose, 'coreLost');
    } else if (cell.kind === 'pickup') {
      if (cell.type === 'ring') s.ballsGainedThisTurn++;
      else if (cell.type === 'coin') s.coinsThisRun++;
      else continue;
      ev.pickupCollected(cell.id, cell.type, true);
    } else if (cell.kind === 'piece') {
      if (cell.type === 'portalEntry' || cell.type === 'portalExit') pairsGone.push(cell.pair);
    }
  }
  return lose;
}

/**
 * RULE-BLK-06 / Tech Spec §5.5 step 2: on-board rows top→bottom; right-movers right→left, then
 * left-movers left→right; each block moves at most once. Any non-empty cell or the edge blocks.
 */
function moveBlocks(s: RunState): void {
  movedN = 0;
  for (let r = 0; r < ROWS - 1; r++) {
    const base = (r + s.offRows) * COLS;
    for (let pass = 0; pass < 2; pass++) {
      const dir = pass === 0 ? 1 : -1;
      for (let k = 0; k < COLS; k++) {
        const c = dir === 1 ? COLS - 1 - k : k;
        const cell = s.grid[base + c];
        if (cell?.kind !== 'block' || cell.type !== 'moving' || cell.moveDir !== dir) continue;
        if (wasMoved(cell.id)) continue;
        moved[movedN++] = cell.id;
        if (tryMove(s, base, c, cell, cell.moveDir)) continue;
        cell.moveDir = cell.moveDir === 1 ? -1 : 1;
        tryMove(s, base, c, cell, cell.moveDir);
      }
    }
  }
}

/** Ids of blocks moved this END_TURN (scratch, so END_TURN allocates nothing: CLAUDE.md #4). */
const moved: number[] = Array.from({ length: ROWS * COLS }, () => 0);
let movedN = 0;

function wasMoved(id: number): boolean {
  for (let i = 0; i < movedN; i++) if (moved[i] === id) return true;
  return false;
}

function tryMove(s: RunState, base: number, c: number, cell: BlockCell, dir: -1 | 1): boolean {
  const to = c + dir;
  if (to < 0 || to >= COLS || s.grid[base + to]?.kind !== 'empty') return false;
  s.grid[base + to] = cell;
  s.grid[base + c] = EMPTY;
  return true;
}
