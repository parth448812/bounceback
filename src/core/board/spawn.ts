// Endless row generator (GDD RULE-GEN-01..04; RULE-GEN-05..09 arrive with the M4 specials).
import { COLS } from '../balance';
import { chance, randInt, seedRng, shuffleInPlace, type RngState } from '../rng';
import type { Cell } from '../types';
import { formatCell } from './codes';
import { EMPTY } from './grid';

/**
 * Fill `row` (COLS cells, written in place at `row[offset + c]`) for `turn`, drawing from `rng` in
 * the GDD order. Returns the next free entity id (ids are handed out in the order created).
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
  // RULE-GEN-02
  const cols = shuffleInPlace(rng, [0, 1, 2, 3, 4, 5, 6]);
  // RULE-GEN-03
  const pHeavy = Math.min(0.1 + turn / 400, 0.35);
  let id = nextId;
  for (let i = 0; i < k; i++) {
    const col = cols[i] as number;
    const hp = chance(rng, pHeavy) ? 2 * turn : turn;
    row[offset + col] = { kind: 'block', id: id++, type: 'square', hp, maxHp: hp, shape: 'square' };
  }
  // RULE-GEN-04: one ring in a random empty column (ascending list of empties).
  const empties: number[] = [];
  for (let c = 0; c < COLS; c++) if (row[offset + c] === EMPTY) empties.push(c);
  const ringCol = empties[randInt(rng, 0, empties.length - 1)] as number;
  row[offset + ringCol] = { kind: 'pickup', id: id++, type: 'ring', firedThisTurn: false };
  return id;
}

/** Codes of the row spawned for `turn` from a fresh `seedRng(seed)` (GEN-01 golden format). */
export function spawnRowCodes(turn: number, seed: number): string[] {
  const row: Cell[] = [];
  spawnRow(turn, seedRng(seed), row, 0, 1);
  return row.map(formatCell);
}
