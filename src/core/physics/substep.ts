// One physics substep for one ball (Tech Spec §4.2). Allocation-free.
import {
  BALL_RADIUS as R,
  BALL_SPEED_PER_TICK as SPEED,
  BOARD_H,
  BOARD_W,
  BLOCK_INSET,
  CELL,
  COLS,
  GEOM_EPS,
  LAUNCH_X_MAX,
  LAUNCH_X_MIN,
  MIN_VY_SIN,
  PICKUP_RADIUS,
  PUSH_OUT_EPS,
  ROWS,
} from '../balance';
import { EMPTY, isSquareShapedBlock, onBoardCellAt } from '../board/grid';
import type { EventBuffer } from '../events';
import type { Ball, BlockCell, BounceSurface, RunState } from '../types';
import { newContact, SEAM_D, SEAM_L, SEAM_R, SEAM_U, squareContact } from './contact';

export interface PhysicsHost {
  readonly state: RunState;
  readonly events: EventBuffer;
  /** A regular or bonus ball left play (landed). */
  onBallGone(): void;
}

/** What happened in a substep (used by the aim preview). */
export interface StepInfo {
  bounced: boolean;
  bx: number;
  by: number;
  landed: boolean;
}

export function newStepInfo(): StepInfo {
  return { bounced: false, bx: 0, by: 0, landed: false };
}

const MIN_VY = SPEED * MIN_VY_SIN;
const BLOCK_SIZE = CELL - 2 * BLOCK_INSET;
const TRIGGER_R2 = (PICKUP_RADIUS + R) * (PICKUP_RADIUS + R);

const contact = newContact();
const best = newContact();
const hitIds = [0, 0, 0];
const overlapped = [0, 0, 0, 0, 0, 0, 0, 0, 0];

/** RULE-FLIGHT-02 anti-loop. */
export function enforceMinVy(b: Ball): void {
  if (Math.abs(b.vy) < MIN_VY) {
    b.vy = b.vy > 0 || b.vy === 0 ? MIN_VY : -MIN_VY;
    b.vx = (b.vx < 0 ? -1 : 1) * Math.sqrt(SPEED * SPEED - b.vy * b.vy);
  }
}

export function renormalize(b: Ball): void {
  const k = SPEED / Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  b.vx *= k;
  b.vy *= k;
}

function bounced(
  h: PhysicsHost,
  b: Ball,
  surface: BounceSurface,
  entityId: number,
  ghost: boolean,
  info: StepInfo,
): void {
  if (!info.bounced) {
    info.bounced = true;
    info.bx = b.x;
    info.by = b.y;
  }
  if (!ghost) h.events.ballBounced(b.id, surface, b.x, b.y, entityId);
}

function seamFlags(s: RunState, row: number, col: number): number {
  let f = 0;
  if (isSquareShapedBlock(onBoardCellAt(s, row, col - 1))) f |= SEAM_L;
  if (isSquareShapedBlock(onBoardCellAt(s, row, col + 1))) f |= SEAM_R;
  if (isSquareShapedBlock(onBoardCellAt(s, row - 1, col))) f |= SEAM_U;
  if (isSquareShapedBlock(onBoardCellAt(s, row + 1, col))) f |= SEAM_D;
  return f;
}

function land(h: PhysicsHost, b: Ball): void {
  const s = h.state;
  b.alive = false;
  const sets = !b.bonus && s.nextLaunchX === null;
  if (sets)
    s.nextLaunchX = b.x < LAUNCH_X_MIN ? LAUNCH_X_MIN : b.x > LAUNCH_X_MAX ? LAUNCH_X_MAX : b.x;
  h.events.ballLanded(b.id, b.x, sets);
  h.onBallGone();
}

/** Ball damage to a block (Tech Spec §4.4). */
function damage(h: PhysicsHost, cell: BlockCell, b: Ball, row: number, col: number): void {
  const s = h.state;
  const dmg = s.activeShot.damage + b.damageBonus;
  cell.hp -= dmg;
  s.stats.damageDealt += dmg;
  h.events.blockHit(cell.id, cell.hp, 'ball');
  if (cell.hp <= 0) {
    s.grid[(row + s.offRows) * COLS + col] = EMPTY;
    s.stats.blocksDestroyed++;
    h.events.blockDestroyed(cell.id, row, col, cell.type, 'ball');
  }
}

function inHit(id: number, n: number): boolean {
  for (let i = 0; i < n; i++) if (hitIds[i] === id) return true;
  return false;
}

/** Triggers on entry (Tech Spec §5.3). M1: +1 rings. */
function triggers(h: PhysicsHost, b: Ball): void {
  const s = h.state;
  const row = Math.floor(b.y / CELL);
  const col = Math.floor(b.x / CELL);
  let n = 0;
  for (let r = row - 1; r <= row + 1; r++) {
    if (r < 0 || r >= ROWS) continue;
    for (let c = col - 1; c <= col + 1; c++) {
      if (c < 0 || c >= COLS) continue;
      const cell = s.grid[(r + s.offRows) * COLS + c];
      if (cell === undefined || cell.kind !== 'pickup') continue;
      const dx = b.x - (c * CELL + CELL / 2);
      const dy = b.y - (r * CELL + CELL / 2);
      if (dx * dx + dy * dy >= TRIGGER_R2) continue;
      overlapped[n++] = cell.id;
      if (b.insideTriggers.includes(cell.id)) continue;
      // Entry. M1 pickups are rings: collect and remove.
      s.ballsGainedThisTurn++;
      h.events.pickupCollected(cell.id, cell.type, false);
      s.grid[(r + s.offRows) * COLS + c] = EMPTY;
    }
  }
  const inside = b.insideTriggers;
  for (let i = 0; i < n; i++) inside[i] = overlapped[i] as number;
  inside.length = n;
}

/**
 * Advance `b` by half a tick and resolve walls, floor, colliders and triggers.
 * `ghost` = aim preview: no damage, events, landing side effects or triggers.
 */
export function substep(h: PhysicsHost, b: Ball, ghost: boolean, info: StepInfo): void {
  const s = h.state;
  info.bounced = false;
  info.landed = false;

  b.x += b.vx / 2;
  b.y += b.vy / 2;

  if (b.x - R < 0) {
    b.x = R;
    b.vx = Math.abs(b.vx);
    bounced(h, b, 'wall', -1, ghost, info);
  } else if (b.x + R > BOARD_W) {
    b.x = BOARD_W - R;
    b.vx = -Math.abs(b.vx);
    bounced(h, b, 'wall', -1, ghost, info);
  }
  if (b.y - R < 0) {
    b.y = R;
    b.vy = Math.abs(b.vy);
    bounced(h, b, 'ceiling', -1, ghost, info);
  }

  if (b.vy > 0 && b.y + R >= BOARD_H) {
    info.landed = true;
    if (!ghost) land(h, b);
    return;
  }

  let hits = 0;
  for (let iter = 0; iter < 3; iter++) {
    const row = Math.floor(b.y / CELL);
    const col = Math.floor(b.x / CELL);
    let found: BlockCell | null = null;
    let fr = 0;
    let fc = 0;
    for (let r = row - 1; r <= row + 1; r++) {
      if (r < 0 || r >= ROWS) continue;
      for (let c = col - 1; c <= col + 1; c++) {
        if (c < 0 || c >= COLS) continue;
        const cell = s.grid[(r + s.offRows) * COLS + c];
        if (cell === undefined || cell.kind !== 'block' || inHit(cell.id, hits)) continue;
        const x0 = c * CELL + BLOCK_INSET;
        const y0 = r * CELL + BLOCK_INSET;
        if (
          !squareContact(
            b.x,
            b.y,
            x0,
            y0,
            x0 + BLOCK_SIZE,
            y0 + BLOCK_SIZE,
            R,
            seamFlags(s, r, c),
            contact,
          )
        ) {
          continue;
        }
        if (found === null || contact.depth > best.depth + GEOM_EPS) {
          found = cell;
          fr = r;
          fc = c;
          best.depth = contact.depth;
          best.nx = contact.nx;
          best.ny = contact.ny;
        }
      }
    }
    if (found === null) break;
    hitIds[hits++] = found.id;
    const push = best.depth + PUSH_OUT_EPS;
    b.x += best.nx * push;
    b.y += best.ny * push;
    const vn = b.vx * best.nx + b.vy * best.ny;
    if (vn < 0) {
      b.vx -= 2 * vn * best.nx;
      b.vy -= 2 * vn * best.ny;
      enforceMinVy(b);
      renormalize(b);
    }
    if (!ghost) damage(h, found, b, fr, fc);
    bounced(h, b, 'block', found.id, ghost, info);
  }

  if (!ghost) triggers(h, b);
}
