// Grid storage and indexing (Tech Spec §2.2).
import { COLS, ROWS } from '../balance';
import type { Cell, RunState } from '../types';

/** The one shared empty cell. Never mutate it. */
export const EMPTY: Cell = Object.freeze({ kind: 'empty' });

/** Cell at an on-board (row 0–11) position, or EMPTY elsewhere (RULE-BOARD-07). */
export function onBoardCellAt(s: RunState, row: number, col: number): Cell {
  if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return EMPTY;
  return s.grid[(row + s.offRows) * COLS + col] as Cell;
}

export function isSquareShapedBlock(c: Cell): boolean {
  return c.kind === 'block' && c.shape === 'square';
}
