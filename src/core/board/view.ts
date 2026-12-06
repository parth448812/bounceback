// Placement overlay (Tech Spec §4.7): physics, triggers and the aim preview read cells through
// this view so the tentative piece is seen exactly as a committed one would be.
import { COLS, ROWS } from '../balance';
import type { Cell, MirrorDir, Placement, RunState } from '../types';
import { EMPTY } from './grid';

/** Id carried by the tentative piece until fire() assigns a real one (portal exit: −2). */
export const TENTATIVE_ID = -1;
export const TENTATIVE_EXIT_ID = -2;

export class GridView {
  /** Overlay cells in use (0, 1, or 2 for a portal pair). */
  private n = 0;
  private r0 = 0;
  private c0 = 0;
  private r1 = 0;
  private c1 = 0;
  private cell0: Cell = EMPTY;
  private cell1: Cell = EMPTY;
  private readonly bumper: Cell = { kind: 'piece', id: TENTATIVE_ID, type: 'bumper' };
  private readonly booster: Cell = { kind: 'piece', id: TENTATIVE_ID, type: 'booster' };
  private readonly splitter: Cell = { kind: 'piece', id: TENTATIVE_ID, type: 'splitter' };
  private readonly mirror: { kind: 'piece'; id: number; type: 'mirror'; dir: MirrorDir } = {
    kind: 'piece',
    id: TENTATIVE_ID,
    type: 'mirror',
    dir: '/',
  };
  private readonly entry = {
    kind: 'piece' as const,
    id: TENTATIVE_ID,
    type: 'portalEntry' as const,
    pair: 0,
  };
  private readonly exit = {
    kind: 'piece' as const,
    id: TENTATIVE_EXIT_ID,
    type: 'portalExit' as const,
    pair: 0,
  };

  /** Mirror the tentative placement (null clears). A portal's pair number is `pair`. */
  set(p: Placement | null, pair = 0): void {
    this.n = 0;
    if (p === null) return;
    if (p.type === 'portal') {
      this.entry.pair = pair;
      this.exit.pair = pair;
      this.cell0 = this.entry;
      this.cell1 = this.exit;
      this.r0 = p.entry.row;
      this.c0 = p.entry.col;
      this.r1 = p.exit.row;
      this.c1 = p.exit.col;
      this.n = 2;
      return;
    }
    if (p.type === 'mirror') {
      this.mirror.dir = p.dir;
      this.cell0 = this.mirror;
    } else this.cell0 = this[p.type];
    this.r0 = p.at.row;
    this.c0 = p.at.col;
    this.n = 1;
  }

  /** On-board cell (rows 0–11) including the overlay; EMPTY elsewhere. */
  cellAt(s: RunState, row: number, col: number): Cell {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return EMPTY;
    return this.onBoard(s, row, col);
  }

  /** Same as cellAt for a position the caller already knows is on-board (hot path). */
  onBoard(s: RunState, row: number, col: number): Cell {
    if (this.n > 0) {
      if (row === this.r0 && col === this.c0) return this.cell0;
      if (this.n > 1 && row === this.r1 && col === this.c1) return this.cell1;
    }
    return s.grid[(row + s.offRows) * COLS + col] as Cell;
  }
}
