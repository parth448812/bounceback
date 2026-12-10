// Damage, destruction, explosions, lasers and Shockwave (Tech Spec §4.4, §5.3, §5.8). Allocation-free.
import { ABILITY_CHARGE_PER_BALL, CELL, CLUSTER_VELOCITIES, COLS, ROWS } from '../balance';
import { EMPTY } from '../board/grid';
import type { EventBuffer } from '../events';
import type { Ball, BlockCell, DestroyCause, RunState } from '../types';

export interface EffectsHost {
  readonly state: RunState;
  readonly events: EventBuffer;
  readonly explosions: ExplosionQueue;
  /** Take the next pool slot (Tech Spec §6.4). */
  spawnBall(x: number, y: number, vx: number, vy: number, bonus: boolean): Ball;
}

/** Bombs waiting to explode, processed breadth-first by wave (RULE-BLK-03). */
export class ExplosionQueue {
  // Pre-sized for every on-board cell (one triple each) so a wave never grows them in tick().
  private next: number[] = Array.from({ length: 3 * ROWS * COLS }, () => 0);
  private cur: number[] = Array.from({ length: 3 * ROWS * COLS }, () => 0);
  private nNext = 0;

  /** Enqueue a destroyed bomb: id, row, col packed as a triple. */
  push(id: number, row: number, col: number): void {
    const q = this.next;
    q[this.nNext * 3] = id;
    q[this.nNext * 3 + 1] = row;
    q[this.nNext * 3 + 2] = col;
    this.nNext++;
  }

  get pending(): boolean {
    return this.nNext > 0;
  }

  /** Swap in the next wave, sorted row-major; returns its length. */
  takeWave(): number {
    const t = this.cur;
    this.cur = this.next;
    this.next = t;
    const n = this.nNext;
    this.nNext = 0;
    const q = this.cur;
    // Insertion sort by (row, col): waves are tiny.
    for (let i = 1; i < n; i++) {
      const id = q[i * 3] as number;
      const r = q[i * 3 + 1] as number;
      const c = q[i * 3 + 2] as number;
      let j = i - 1;
      while (j >= 0) {
        const rj = q[j * 3 + 1] as number;
        const cj = q[j * 3 + 2] as number;
        if (rj < r || (rj === r && cj <= c)) break;
        q[(j + 1) * 3] = q[j * 3] as number;
        q[(j + 1) * 3 + 1] = rj;
        q[(j + 1) * 3 + 2] = cj;
        j--;
      }
      q[(j + 1) * 3] = id;
      q[(j + 1) * 3 + 1] = r;
      q[(j + 1) * 3 + 2] = c;
    }
    return n;
  }

  /** Entry i of the current wave: 0 = id, 1 = row, 2 = col. */
  at(i: number, k: 0 | 1 | 2): number {
    return this.cur[i * 3 + k] as number;
  }
}

/** Meter cap (RULE-ABL-03). */
export function meterCap(s: RunState): number {
  return ABILITY_CHARGE_PER_BALL * s.ballCount;
}

/** Remove a block and run its on-destroy effect (Tech Spec §4.4). */
export function destroy(
  h: EffectsHost,
  cell: BlockCell,
  row: number,
  col: number,
  cause: DestroyCause,
): void {
  const s = h.state;
  s.grid[(row + s.offRows) * COLS + col] = EMPTY;
  s.stats.blocksDestroyed++;
  h.events.blockDestroyed(cell.id, row, col, cell.type, cause);
  if (cell.type === 'bomb') h.explosions.push(cell.id, row, col);
  else if (cell.type === 'cluster' && s.phase === 'RESOLVING') {
    const cx = col * CELL + CELL / 2;
    const cy = row * CELL + CELL / 2;
    for (let i = 0; i < CLUSTER_VELOCITIES.length; i += 2) {
      const b = h.spawnBall(
        cx,
        cy,
        CLUSTER_VELOCITIES[i] as number,
        CLUSTER_VELOCITIES[i + 1] as number,
        true,
      );
      h.events.bonusBallSpawned(b.id, 'cluster');
    }
  }
}

/** Ball damage to a block; charges the meter (RULE-FLIGHT-04, RULE-ABL-02). */
export function ballDamage(
  h: EffectsHost,
  cell: BlockCell,
  b: Ball,
  row: number,
  col: number,
): void {
  if (cell.type === 'steel') return;
  const s = h.state;
  const dmg = s.activeShot.damage + b.damageBonus;
  cell.hp -= dmg;
  s.stats.damageDealt += dmg;
  h.events.blockHit(cell.id, cell.hp, 'ball');
  const cap = meterCap(s);
  s.meter.charge = Math.min(s.meter.charge + dmg, cap);
  if (s.meter.charge >= cap && !s.meterFullEmitted) {
    s.meterFullEmitted = true;
    h.events.meterFull();
  }
  if (cell.hp <= 0) destroy(h, cell, row, col, 'ball');
}

function laserHit(h: EffectsHost, row: number, col: number, dmg: number): void {
  const s = h.state;
  const cell = s.grid[(row + s.offRows) * COLS + col];
  if (cell?.kind !== 'block' || cell.type === 'steel') return;
  cell.hp -= dmg;
  h.events.blockHit(cell.id, cell.hp, 'laser');
  if (cell.hp <= 0) destroy(h, cell, row, col, 'laser');
}

/** Laser pickup fired by ball `b` at (row, col): its row and/or column, row-major (RULE-PU-03..05). */
export function fireLaser(
  h: EffectsHost,
  type: 'laserH' | 'laserV' | 'laserX',
  id: number,
  row: number,
  col: number,
  b: Ball,
): void {
  const dmg = h.state.activeShot.damage + b.damageBonus;
  h.events.laserFired(id, type, row, col);
  const vertical = type !== 'laserH';
  const horizontal = type !== 'laserV';
  if (vertical) for (let r = 0; r < row; r++) laserHit(h, r, col, dmg);
  if (horizontal) for (let c = 0; c < COLS; c++) if (c !== col) laserHit(h, row, c, dmg);
  if (vertical) for (let r = row + 1; r < ROWS; r++) laserHit(h, r, col, dmg);
}

/** Explode every queued bomb, wave by wave (Tech Spec §4.4). Off-board rows are untouched. */
export function processExplosions(h: EffectsHost): void {
  const q = h.explosions;
  const s = h.state;
  while (q.pending) {
    const n = q.takeWave();
    for (let i = 0; i < n; i++) {
      const row = q.at(i, 1);
      const col = q.at(i, 2);
      h.events.bombExploded(q.at(i, 0), row, col);
      for (let r = row - 1; r <= row + 1; r++) {
        if (r < 0 || r >= ROWS) continue;
        for (let c = col - 1; c <= col + 1; c++) {
          if (c < 0 || c >= COLS || (r === row && c === col)) continue;
          const cell = s.grid[(r + s.offRows) * COLS + c];
          if (cell?.kind === 'block') destroy(h, cell, r, c, 'bomb');
        }
      }
    }
  }
}

/**
 * Destroy every block in the lowest `rows` on-board rows that have one; bombs explode after
 * (Shockwave: 2 rows, RULE-ABL-11; Golden Core: 1 row, RULE-CORE-10).
 */
export function shockwave(h: EffectsHost, cause: 'shockwave' | 'goldenCore', rows: number): void {
  const s = h.state;
  let left = rows;
  for (let r = ROWS - 1; r >= 0 && left > 0; r--) {
    let found = false;
    for (let c = 0; c < COLS; c++) {
      const cell = s.grid[(r + s.offRows) * COLS + c];
      if (cell?.kind !== 'block') continue;
      found = true;
      destroy(h, cell, r, c, cause);
    }
    if (found) left--;
  }
  processExplosions(h);
}
