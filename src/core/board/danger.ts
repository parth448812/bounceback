// Danger query (GDD §11): which columns of row 10 hold something the next advance would lose on.
// Mirrors resolveBottom in turn/endTurn.ts: a non-steel block or a non-golden Core.
import { COLS, ROWS } from '../balance';
import type { RunState } from '../types';

export function dangerColumns(s: Readonly<RunState>, out: number[]): number {
  out.length = 0;
  const at = (ROWS - 2 + s.offRows) * COLS;
  for (let c = 0; c < COLS; c++) {
    const cell = s.grid[at + c];
    if (cell === undefined) continue;
    if ((cell.kind === 'block' && cell.type !== 'steel') || (cell.kind === 'core' && !cell.golden))
      out.push(c);
  }
  return out.length;
}
