// Placement overlay (Tech Spec §4.7): physics, triggers and the aim preview read cells through
// this view so the tentative piece is seen exactly as a committed one would be.
import { COLS, ROWS } from '../balance';
import type { Cell, MirrorDir, Placement, RunState } from '../types';
import { EMPTY } from './grid';

/** Id carried by the tentative piece until fire() assigns a real one. */
export const TENTATIVE_ID = -1;

export class GridView {
  private active = false;
  private row = 0;
  private col = 0;
  private readonly bumper: Cell = { kind: 'piece', id: TENTATIVE_ID, type: 'bumper' };
  private readonly mirror: { kind: 'piece'; id: number; type: 'mirror'; dir: MirrorDir } = {
    kind: 'piece',
    id: TENTATIVE_ID,
    type: 'mirror',
    dir: '/',
  };
  private cell: Cell = EMPTY;

  /** Mirror the tentative placement (null clears). M2 overlays bumpers and mirrors. */
  set(p: Placement | null): void {
    this.active = false;
    if (p === null) return;
    if (p.type === 'bumper') this.cell = this.bumper;
    else if (p.type === 'mirror') {
      this.mirror.dir = p.dir;
      this.cell = this.mirror;
    } else return;
    this.active = true;
    this.row = p.at.row;
    this.col = p.at.col;
  }

  /** On-board cell (rows 0–11) including the overlay; EMPTY elsewhere. */
  cellAt(s: RunState, row: number, col: number): Cell {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return EMPTY;
    if (this.active && row === this.row && col === this.col) return this.cell;
    return s.grid[(row + s.offRows) * COLS + col] as Cell;
  }

  /** Same as cellAt for a position the caller already knows is on-board (hot path). */
  onBoard(s: RunState, row: number, col: number): Cell {
    if (this.active && row === this.row && col === this.col) return this.cell;
    return s.grid[(row + s.offRows) * COLS + col] as Cell;
  }
}
