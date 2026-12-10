// One physics substep for one ball (Tech Spec §4.2). Allocation-free.
import {
  BALL_RADIUS as R,
  BALL_SPEED_PER_TICK as SPEED,
  BOARD_H,
  BOARD_W,
  BLOCK_INSET,
  BUMPER_RADIUS,
  CELL,
  COLS,
  CORE_RADIUS,
  GEOM_EPS,
  GOLDEN_CORE_COINS,
  BOOSTER_MAX_BONUS,
  LAUNCH_X_MAX,
  LAUNCH_X_MIN,
  MIN_VY_SIN,
  PICKUP_RADIUS,
  PUSH_OUT_EPS,
  ROWS,
  SPLIT_COS,
  SPLIT_SIN,
} from '../balance';
import { EMPTY, isSquareShapedBlock } from '../board/grid';
import type { GridView } from '../board/view';
import type { Ball, BounceSurface, Cell, RunState } from '../types';
import { ballDamage, fireLaser, shockwave, type EffectsHost } from './effects';
import {
  bumperContact,
  mirrorContact,
  mirrorSegment,
  newContact,
  SEAM_D,
  SEAM_L,
  SEAM_R,
  SEAM_U,
  squareContact,
  triangleContact,
} from './contact';

export interface PhysicsHost extends EffectsHost {
  /** Grid lookup including the tentative placement (Tech Spec §4.7). */
  readonly view: GridView;
  /** A regular or bonus ball left play (landed). */
  onBallGone(): void;
  /** A ball entered the level Core: the level is won (RULE-CORE-02, Tech Spec §5.3). */
  sinkCore(ballId: number): void;
}

/** What happened in a substep (used by the aim preview). */
export interface StepInfo {
  bounced: boolean;
  bx: number;
  by: number;
  landed: boolean;
  /** The ghost went through a portal: (jx, jy) is where it entered. */
  jumped: boolean;
  jx: number;
  jy: number;
}

export function newStepInfo(): StepInfo {
  return { bounced: false, bx: 0, by: 0, landed: false, jumped: false, jx: 0, jy: 0 };
}

const MIN_VY = SPEED * MIN_VY_SIN;
const BLOCK_SIZE = CELL - 2 * BLOCK_INSET;
const TRIGGER_R2 = (PICKUP_RADIUS + R) * (PICKUP_RADIUS + R);
const CORE_R2 = (CORE_RADIUS + R) * (CORE_RADIUS + R);

const contact = newContact();
const best = newContact();
const hitIds = [0, 0, 0];
/** Blocks damaged by this ball this substep (RULE-FLIGHT-05). */
const damagedIds = [0, 0, 0, 0, 0, 0, 0, 0, 0];
const touchCells: Cell[] = [];
const touchRC = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const overlapped = [0, 0, 0, 0, 0, 0, 0, 0, 0];
const seg = [0, 0, 0, 0];

/** RULE-FLIGHT-02 anti-loop. */
export function enforceMinVy(b: Ball): void {
  if (Math.abs(b.vy) < MIN_VY) {
    b.vy = b.vy > -GEOM_EPS ? MIN_VY : -MIN_VY;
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

function seamFlags(v: GridView, s: RunState, row: number, col: number): number {
  let f = 0;
  if (isSquareShapedBlock(v.cellAt(s, row, col - 1))) f |= SEAM_L;
  if (isSquareShapedBlock(v.cellAt(s, row, col + 1))) f |= SEAM_R;
  if (isSquareShapedBlock(v.cellAt(s, row - 1, col))) f |= SEAM_U;
  if (isSquareShapedBlock(v.cellAt(s, row + 1, col))) f |= SEAM_D;
  return f;
}

/** Contact between `b` and the collider in cell (r, c), written into `contact`. */
function colliderContact(
  h: PhysicsHost,
  cell: Cell,
  b: Ball,
  r: number,
  c: number,
  prevX: number,
  prevY: number,
): boolean {
  if (cell.kind === 'block') {
    const x0 = c * CELL + BLOCK_INSET;
    const y0 = r * CELL + BLOCK_INSET;
    if (cell.shape !== 'square')
      return triangleContact(
        b.x,
        b.y,
        cell.shape,
        x0,
        y0,
        x0 + BLOCK_SIZE,
        y0 + BLOCK_SIZE,
        R,
        contact,
      );
    const seam = seamFlags(h.view, h.state, r, c);
    return squareContact(b.x, b.y, x0, y0, x0 + BLOCK_SIZE, y0 + BLOCK_SIZE, R, seam, contact);
  }
  if (cell.kind !== 'piece') return false;
  if (cell.type === 'bumper') {
    const cx = c * CELL + CELL / 2;
    const cy = r * CELL + CELL / 2;
    return bumperContact(b.x, b.y, cx, cy, BUMPER_RADIUS, R, contact);
  }
  if (cell.type === 'mirror') {
    mirrorSegment(r, c, cell.dir, seg);
    const ax = seg[0] as number;
    const ay = seg[1] as number;
    const bx = seg[2] as number;
    const by = seg[3] as number;
    return mirrorContact(b.x, b.y, ax, ay, bx, by, R, prevX, prevY, contact);
  }
  return false;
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

function inHit(id: number, n: number): boolean {
  return inList(hitIds, n, id);
}

function inList(list: number[], n: number, id: number): boolean {
  for (let i = 0; i < n; i++) if (list[i] === id) return true;
  return false;
}

function has(list: number[], id: number): boolean {
  for (let i = 0; i < list.length; i++) if (list[i] === id) return true;
  return false;
}

/** Center of the exit of portal pair `pair` (on-board, through the overlay), or false. */
function findExit(h: PhysicsHost, pair: number, out: number[]): boolean {
  const s = h.state;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = h.view.onBoard(s, r, c);
      if (cell.kind === 'piece' && cell.type === 'portalExit' && cell.pair === pair) {
        out[0] = c * CELL + CELL / 2;
        out[1] = r * CELL + CELL / 2;
        out[2] = cell.id;
        return true;
      }
    }
  }
  return false;
}
const exitAt = [0, 0, 0];

/**
 * Triggers on entry (Tech Spec §5.3). The ghost (aim preview) only follows portal entries.
 * Returns after a portal jump: the ball triggers nothing else this substep.
 */
function triggers(h: PhysicsHost, b: Ball, ghost: boolean, info: StepInfo): void {
  const s = h.state;
  const row = Math.floor(b.y / CELL);
  const col = Math.floor(b.x / CELL);
  let n = 0;
  for (let r = row - 1; r <= row + 1; r++) {
    if (r < 0 || r >= ROWS) continue;
    for (let c = col - 1; c <= col + 1; c++) {
      if (c < 0 || c >= COLS) continue;
      const cell = h.view.onBoard(s, r, c);
      let r2 = TRIGGER_R2;
      if (cell.kind === 'core') r2 = CORE_R2;
      else if (cell.kind === 'piece') {
        if (cell.type === 'bumper' || cell.type === 'mirror') continue;
      } else if (cell.kind !== 'pickup') continue;
      if (ghost && (cell.kind !== 'piece' || cell.type !== 'portalEntry')) continue;
      const cx = c * CELL + CELL / 2;
      const cy = r * CELL + CELL / 2;
      const dx = b.x - cx;
      const dy = b.y - cy;
      if (dx * dx + dy * dy >= r2) continue;
      overlapped[n++] = cell.id;
      if (has(b.insideTriggers, cell.id)) continue;
      const at = (r + s.offRows) * COLS + c;
      if (cell.kind === 'pickup') {
        switch (cell.type) {
          case 'ring':
            s.ballsGainedThisTurn++;
            h.events.pickupCollected(cell.id, cell.type, false);
            s.grid[at] = EMPTY;
            break;
          case 'coin':
            s.coinsThisRun++;
            h.events.pickupCollected(cell.id, cell.type, false);
            s.grid[at] = EMPTY;
            break;
          default:
            cell.firedThisTurn = true;
            fireLaser(h, cell.type, cell.id, r, c, b);
        }
      } else if (cell.kind === 'core') {
        if (cell.golden) {
          s.grid[at] = EMPTY;
          s.coinsThisRun += GOLDEN_CORE_COINS;
          shockwave(h, 'goldenCore', 1);
          h.events.coreSunk(b.id, true);
        } else {
          // Every ball is gone and the phase is WON: nothing else this substep (COR-01).
          h.sinkCore(b.id);
          return;
        }
      } else if (cell.type === 'booster') {
        if (b.damageBonus < BOOSTER_MAX_BONUS) {
          b.damageBonus = b.damageBonus === 0 ? 1 : 2;
          h.events.boosted(b.id, b.damageBonus);
        }
      } else if (cell.type === 'splitter') {
        if (!b.bonus && !inList(b.splitUsed, b.splitN, cell.id)) {
          b.splitUsed[b.splitN++] = cell.id;
          split(h, b, cx, cy, cell.id, -1);
          split(h, b, cx, cy, cell.id, 1);
          if (!has(s.splitGains, cell.id)) {
            s.splitGains.push(cell.id);
            s.ballsGainedThisTurn++;
            h.events.splitGain(cell.id);
          }
        }
      } else if (cell.type === 'portalEntry') {
        // A ball uses a given pair at most once per flight; after that the entry does nothing.
        if (inList(b.portalsUsed, b.portalN, cell.pair)) continue;
        if (!findExit(h, cell.pair, exitAt)) continue;
        b.portalsUsed[b.portalN++] = cell.pair;
        if (ghost) {
          info.jumped = true;
          info.jx = b.x;
          info.jy = b.y;
        } else h.events.portalTravel(b.id, cell.pair);
        b.x = exitAt[0] as number;
        b.y = exitAt[1] as number;
        b.insideTriggers.length = 0;
        b.insideTriggers.push(exitAt[2] as number);
        return;
      }
    }
  }
  const inside = b.insideTriggers;
  for (let i = 0; i < n; i++) inside[i] = overlapped[i] as number;
  inside.length = n;
}

/** A Splitter bonus ball: `b`'s velocity rotated by ±30° (RULE-PC-14). */
function split(h: PhysicsHost, b: Ball, cx: number, cy: number, id: number, sign: 1 | -1): void {
  const s = SPLIT_SIN * sign;
  const nb = h.spawnBall(cx, cy, b.vx * SPLIT_COS - b.vy * s, b.vx * s + b.vy * SPLIT_COS, true);
  enforceMinVy(nb);
  renormalize(nb);
  nb.damageBonus = b.damageBonus;
  nb.insideTriggers.push(id);
  h.events.bonusBallSpawned(nb.id, 'splitter');
}

/** Pierce (RULE-ABL-12): damage each overlapped non-steel block once per entry. */
function pierce(h: PhysicsHost, b: Ball, prevX: number, prevY: number): void {
  const s = h.state;
  const row = Math.floor(b.y / CELL);
  const col = Math.floor(b.x / CELL);
  let n = 0;
  for (let r = row - 1; r <= row + 1; r++) {
    if (r < 0 || r >= ROWS) continue;
    for (let c = col - 1; c <= col + 1; c++) {
      if (c < 0 || c >= COLS) continue;
      const cell = h.view.onBoard(s, r, c);
      if (cell.kind !== 'block' || cell.type === 'steel') continue;
      if (!colliderContact(h, cell, b, r, c, prevX, prevY)) continue;
      overlapped[n++] = cell.id;
      if (!has(b.insidePierce, cell.id)) ballDamage(h, cell, b, r, c);
    }
  }
  const inside = b.insidePierce;
  for (let i = 0; i < n; i++) inside[i] = overlapped[i] as number;
  inside.length = n;
}

/** Clamp to the side walls and the ceiling, reflecting the velocity component (RULE-FLIGHT-01). */
function walls(h: PhysicsHost, b: Ball, ghost: boolean, info: StepInfo): void {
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
}

/**
 * Advance `b` by half a tick and resolve walls, floor, colliders and triggers.
 * `ghost` = aim preview: no damage, events, landing side effects or triggers.
 */
export function substep(h: PhysicsHost, b: Ball, ghost: boolean, info: StepInfo): void {
  const s = h.state;
  info.bounced = false;
  info.landed = false;
  const prevX = b.x;
  const prevY = b.y;

  b.x += b.vx / 2;
  b.y += b.vy / 2;

  walls(h, b, ghost, info);

  if (b.vy > 0 && b.y + R >= BOARD_H) {
    info.landed = true;
    if (!ghost) land(h, b);
    return;
  }

  // The guide pierces while Pierce is armed, so it shows the shot that will be fired (RULE-AIM-04).
  const piercing = ghost ? s.pendingAbility === 'pierce' : s.activeShot.pierce;
  let hits = 0;
  let damaged = 0;
  for (let iter = 0; iter < 3; iter++) {
    const row = Math.floor(b.y / CELL);
    const col = Math.floor(b.x / CELL);
    let found: Cell | null = null;
    let touching = 0;
    for (let r = row - 1; r <= row + 1; r++) {
      if (r < 0 || r >= ROWS) continue;
      for (let c = col - 1; c <= col + 1; c++) {
        if (c < 0 || c >= COLS) continue;
        const cell = h.view.onBoard(s, r, c);
        if (cell.kind !== 'block' && cell.kind !== 'piece') continue;
        if (piercing && cell.kind === 'block' && cell.type !== 'steel') continue;
        if (inHit(cell.id, hits)) continue;
        if (!colliderContact(h, cell, b, r, c, prevX, prevY)) continue;
        if (cell.kind === 'block') {
          touchCells[touching] = cell;
          touchRC[2 * touching] = r;
          touchRC[2 * touching + 1] = c;
          touching++;
        }
        if (found === null || contact.depth > best.depth + GEOM_EPS) {
          found = cell;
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
    // Every block the ball touched takes its damage once, in scan order (row-major): a ball in
    // the seam between two blocks hits both, but bounces once (RULE-FLIGHT-05).
    if (!ghost) {
      for (let k = 0; k < touching; k++) {
        const t = touchCells[k] as Cell;
        if (t.kind !== 'block' || inList(damagedIds, damaged, t.id)) continue;
        damagedIds[damaged++] = t.id;
        ballDamage(h, t, b, touchRC[2 * k] as number, touchRC[2 * k + 1] as number);
      }
    }
    let surface: BounceSurface = 'block';
    if (found.kind !== 'block') surface = found.type === 'mirror' ? 'mirror' : 'bumper';
    bounced(h, b, surface, found.id, ghost, info);
  }

  if (piercing && !ghost) pierce(h, b, prevX, prevY);

  // A push-out off a bumper or mirror can cross a wall or the ceiling (Tech Spec §4.2).
  if (hits > 0) walls(h, b, ghost, info);

  info.jumped = false;
  triggers(h, b, ghost, info);
}
