// Placement controller (Tech Spec §7.3): IDLE → PLACING(cursor) → Place → IDLE; portals take two cells.
import {
  COLS,
  ROWS,
  type Cellref,
  type MirrorDir,
  type PieceType,
  type Placement,
  type Run,
} from '../core/index';
import type { Intent } from './intents';

export type PlacementState = 'IDLE' | 'PLACING' | 'PLACING_ENTRY' | 'PLACING_EXIT';

const MAX_ROW = ROWS - 2; // never the danger row (RULE-PC-02)
const DEFAULT_CURSOR: Cellref = { row: ROWS - 4, col: (COLS - 1) / 2 };

export interface Ghost {
  type: PieceType;
  at: Cellref;
  dir?: MirrorDir;
  valid: boolean;
}

export class PlacementController {
  state: PlacementState = 'IDLE';
  cursor: Cellref = { ...DEFAULT_CURSOR };
  /** False while a pointer hovers off the board. */
  cursorOnBoard = true;
  private entry: Cellref | null = null;

  constructor(private readonly run: () => Run) {}

  handle(i: Intent): boolean {
    switch (i.t) {
      case 'PlaceMode':
        if (i.on) this.enter();
        else this.leave();
        return true;
      case 'CursorMove':
        if (this.state === 'IDLE') return false;
        this.cursor = {
          row: clamp(this.cursor.row + i.dy, this.minRow(), MAX_ROW),
          col: clamp(this.cursor.col + i.dx, 0, COLS - 1),
        };
        this.cursorOnBoard = true;
        return true;
      case 'CursorTo':
        if (this.state === 'IDLE') return false;
        this.cursorOnBoard = i.cell !== null;
        if (i.cell) this.cursor = { ...i.cell };
        return true;
      case 'Place':
        return this.place();
      case 'Rotate':
        return this.rotate();
      case 'TakeBack':
        this.run().clearPlacement();
        this.leave();
        return true;
      case 'Back':
        if (this.state === 'PLACING_EXIT') {
          this.state = 'PLACING_ENTRY';
          if (this.entry) this.cursor = { ...this.entry };
          this.entry = null;
          return true;
        }
        if (this.state === 'IDLE') return false;
        this.leave();
        return true;
      default:
        return false;
    }
  }

  active(): boolean {
    return this.state !== 'IDLE';
  }

  /** Whether `Place` at the cursor would be accepted (renderer shows red when false). */
  cursorValid(): boolean {
    if (this.state === 'IDLE' || !this.cursorOnBoard) return false;
    const c = this.cursor;
    if (c.row < this.minRow() || c.row > MAX_ROW || c.col < 0 || c.col >= COLS) return false;
    if (this.state === 'PLACING_EXIT' && this.entry && same(this.entry, c)) return false;
    const s = this.run().state;
    return s.grid[(c.row + s.offRows) * COLS + c.col]?.kind === 'empty';
  }

  /** What to draw at the cursor while placing. */
  ghost(): Ghost | null {
    const type = this.run().pieceQueue()[0];
    if (this.state === 'IDLE' || !type || !this.cursorOnBoard) return null;
    const g: Ghost = { type, at: { ...this.cursor }, valid: this.cursorValid() };
    if (type === 'mirror') g.dir = this.mirrorDir();
    return g;
  }

  /** Portal entry chosen so far (PLACING_EXIT). */
  pendingEntry(): Cellref | null {
    return this.entry;
  }

  reset(): void {
    this.state = 'IDLE';
    this.entry = null;
    this.cursorOnBoard = true;
  }

  /** Endless keeps row 0 empty (RULE-END-02). */
  private minRow(): number {
    return this.run().config.mode.kind === 'endless' ? 1 : 0;
  }

  private enter(): void {
    if (this.state !== 'IDLE') return;
    const run = this.run();
    const type = run.pieceQueue()[0];
    if (!type || run.state.phase !== 'AIMING') return;
    const at = tentativeCell(run.state.pieces.tentative);
    if (at) this.cursor = { ...at };
    this.cursorOnBoard = true;
    this.state = type === 'portal' ? 'PLACING_ENTRY' : 'PLACING';
  }

  private leave(): void {
    this.reset();
  }

  private place(): boolean {
    if (this.state === 'IDLE') return false;
    const run = this.run();
    const t = run.state.pieces.tentative;
    if (
      this.state === 'PLACING' &&
      t?.type === 'mirror' &&
      this.cursorOnBoard &&
      same(t.at, this.cursor)
    ) {
      this.rotate();
      return true;
    }
    if (!this.cursorValid()) return false;
    const type = run.pieceQueue()[0];
    if (!type) return false;
    if (this.state === 'PLACING_ENTRY') {
      this.entry = { ...this.cursor };
      this.state = 'PLACING_EXIT';
      return true;
    }
    let p: Placement;
    if (type === 'portal') {
      if (!this.entry) return false;
      p = { type: 'portal', entry: this.entry, exit: { ...this.cursor } };
    } else if (type === 'mirror')
      p = { type: 'mirror', at: { ...this.cursor }, dir: this.mirrorDir() };
    else p = { type, at: { ...this.cursor } };
    if (!run.setPlacement(p).ok) return false;
    this.reset();
    return true;
  }

  private rotate(): boolean {
    const run = this.run();
    const t = run.state.pieces.tentative;
    if (t?.type !== 'mirror') return false;
    return run.setPlacement({ ...t, dir: t.dir === '/' ? '\\' : '/' }).ok;
  }

  private mirrorDir(): MirrorDir {
    const t = this.run().state.pieces.tentative;
    return t?.type === 'mirror' ? t.dir : '/';
  }
}

function tentativeCell(p: Placement | null): Cellref | null {
  if (!p) return null;
  return p.type === 'portal' ? p.entry : p.at;
}
function same(a: Cellref, b: Cellref): boolean {
  return a.row === b.row && a.col === b.col;
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
