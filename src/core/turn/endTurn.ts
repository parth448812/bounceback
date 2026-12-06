// END_TURN (GDD RULE-TURN-03, Tech Spec §5.5). Steps 1–2 (lasers, Moving blocks) arrive in M4.
import { ABILITY_CHARGE_PER_BALL, COLS, ENDLESS_SPAWN_ROW, ROWS } from '../balance';
import { EMPTY } from '../board/grid';
import { spawnRow } from '../board/spawn';
import type { EventBuffer } from '../events';
import type { RunConfig, RunState } from '../types';

export interface TurnHost {
  readonly config: RunConfig;
  readonly state: RunState;
  readonly events: EventBuffer;
}

export function endTurn(h: TurnHost, recalled: boolean): void {
  const s = h.state;
  const ev = h.events;

  // (3) Advance: resolve anything still in row 11 (hand-built states only), shift (or reveal a
  // hidden row), then resolve what just reached row 11 and empty it (kill row, RULE-BOARD-02).
  const bottom = (ROWS - 1 + s.offRows) * COLS;
  let crushed = resolveBottom(s, ev, bottom);
  if (s.offRows > 0) {
    s.grid.length -= COLS;
    s.offRows--;
  } else {
    for (let i = s.grid.length - 1; i >= COLS; i--) s.grid[i] = s.grid[i - COLS] ?? EMPTY;
    for (let c = 0; c < COLS; c++) s.grid[c] = EMPTY;
  }
  const killRow = (ROWS - 1 + s.offRows) * COLS;
  if (resolveBottom(s, ev, killRow)) crushed = true;
  // On a loss the killer stays visible in row 11; otherwise the kill row is emptied.
  if (!crushed) for (let c = 0; c < COLS; c++) s.grid[killRow + c] = EMPTY;

  // (4) Lose check.
  if (crushed) {
    s.phase = 'LOST';
    s.loseReason = 'crushed';
    ev.lost(s.turn, 'crushed');
    return;
  }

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
  s.phase = 'AIMING';
  ev.turnEnded(ended, recalled);
  ev.rowsAdvanced();
  if (endless) ev.rowSpawned(s.turn);
}

/** GDD §5.1 for the COLS cells of the bottom row starting at `at`. Returns true if crushed. */
function resolveBottom(s: RunState, ev: EventBuffer, at: number): boolean {
  let crushed = false;
  for (let c = 0; c < COLS; c++) {
    const cell = s.grid[at + c];
    if (cell === undefined) continue;
    if (cell.kind === 'block') {
      if (cell.type !== 'steel') crushed = true;
    } else if (cell.kind === 'pickup' && cell.type === 'ring') {
      s.ballsGainedThisTurn++;
      ev.pickupCollected(cell.id, cell.type, true);
    }
  }
  return crushed;
}
