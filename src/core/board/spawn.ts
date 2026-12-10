// Endless row generator (GDD RULE-GEN-01..09).
import { COLS, GOLDEN_CORE_EVERY } from '../balance';
import { chance, randInt, seedRng, shuffleInPlace, type RngState } from '../rng';
import type { BlockCell, Cell, Shape } from '../types';
import { formatCell } from './codes';
import { EMPTY } from './grid';

const TRI_SHAPES = ['triNE', 'triNW', 'triSE', 'triSW'] as const;
const LASERS = ['laserH', 'laserV', 'laserX'] as const;

// Scratch (END_TURN runs inside tick(), which allocates nothing but the new cells: CLAUDE.md #4).
const empties: number[] = Array.from({ length: COLS }, () => 0);
const cols: number[] = Array.from({ length: COLS }, (_, c) => c);
const blocks: BlockCell[] = [];

/** Random empty column of the row (ascending list), or -1 (RULE-GEN-04..07, Tech Spec §5.7). */
function emptyCol(rng: RngState, row: Cell[], offset: number): number {
  let n = 0;
  for (let c = 0; c < COLS; c++) if (row[offset + c] === EMPTY) empties[n++] = c;
  if (n === 0) return -1;
  return empties[randInt(rng, 0, n - 1)] as number;
}

/**
 * Fill `row` (COLS cells, written in place at `row[offset + c]`) for `turn`, drawing from `rng` in
 * the GDD order (RULE-GEN-01..09, Tech Spec §5.7). Returns the next free entity id (ids are handed
 * out in the order created: blocks, ring, Golden Core, coin, laser).
 */
export function spawnRow(
  turn: number,
  rng: RngState,
  row: Cell[],
  offset: number,
  nextId: number,
): number {
  for (let c = 0; c < COLS; c++) row[offset + c] = EMPTY;
  // RULE-GEN-01
  const k = Math.min(Math.max(randInt(rng, 2, 4) + Math.floor(turn / 20), 2), 6);
  // RULE-GEN-02: all 9 columns.
  for (let c = 0; c < COLS; c++) cols[c] = c;
  shuffleInPlace(rng, cols);
  // RULE-GEN-03
  const pHeavy = Math.min(0.1 + turn / 400, 0.35);
  let id = nextId;
  for (let i = 0; i < k; i++) {
    const col = cols[i] as number;
    const hp = chance(rng, pHeavy) ? 2 * turn : turn;
    const b: BlockCell = {
      kind: 'block',
      id: id++,
      type: 'square',
      hp,
      maxHp: hp,
      shape: 'square',
    };
    blocks[i] = b;
    row[offset + col] = b;
  }
  // RULE-GEN-04: one ring.
  const ringCol = emptyCol(rng, row, offset);
  row[offset + ringCol] = { kind: 'pickup', id: id++, type: 'ring', firedThisTurn: false };
  // RULE-GEN-05: Golden Core every 10th turn.
  if (turn % GOLDEN_CORE_EVERY === 0) {
    const c = emptyCol(rng, row, offset);
    if (c >= 0) row[offset + c] = { kind: 'core', id: id++, golden: true };
  }
  // RULE-GEN-06: coin.
  if (chance(rng, 0.25)) {
    const c = emptyCol(rng, row, offset);
    if (c >= 0) row[offset + c] = { kind: 'pickup', id: id++, type: 'coin', firedThisTurn: false };
  }
  // RULE-GEN-07: laser from turn 10.
  if (turn >= 10 && chance(rng, 0.15)) {
    if (hasEmpty(row, offset)) {
      const type = LASERS[randInt(rng, 0, 2)] as (typeof LASERS)[number];
      const c = emptyCol(rng, row, offset);
      row[offset + c] = { kind: 'pickup', id: id++, type, firedThisTurn: false };
    }
  }
  // RULE-GEN-08/09: per-block type roll, first match wins.
  let steel = false;
  for (let i = 0; i < k; i++) {
    const b = blocks[i] as BlockCell;
    if (turn >= 25 && !steel && chance(rng, 0.04)) {
      steel = true;
      b.type = 'steel';
      b.hp = Infinity;
      b.maxHp = Infinity;
    } else if (turn >= 15 && chance(rng, 0.06)) {
      b.type = 'bomb';
      b.hp = Math.ceil(1.5 * b.hp);
      b.maxHp = b.hp;
    } else if (turn >= 20 && chance(rng, 0.05)) {
      b.type = 'cluster';
    } else if (turn >= 35 && chance(rng, 0.05)) {
      b.type = 'moving';
      b.moveDir = chance(rng, 0.5) ? 1 : -1;
    } else if (turn >= 5 && chance(rng, 0.15)) {
      b.type = 'triangle';
      b.shape = TRI_SHAPES[randInt(rng, 0, 3)] as Shape;
    }
  }
  return id;
}

function hasEmpty(row: Cell[], offset: number): boolean {
  for (let c = 0; c < COLS; c++) if (row[offset + c] === EMPTY) return true;
  return false;
}

/** Codes of the row spawned for `turn` from a fresh `seedRng(seed)` (GEN-01 golden format). */
export function spawnRowCodes(turn: number, seed: number): string[] {
  const row: Cell[] = [];
  spawnRow(turn, seedRng(seed), row, 0, 1);
  return row.map(formatCell);
}
