// Cell codes (GDD §9.2) with snapshot extras: "/<maxHp>" and "#<id>" (Tech Spec §6.1).
// Subset so far: empty, Square, +1 ring (M1); Bumper, Mirror (M2). The rest arrive with their mechanics (M2–M5).
import type { Cell } from '../types';
import { EMPTY } from './grid';

export interface ParsedCell {
  /** EMPTY, or a cell whose id is `id` (or 0 when the code carries none). */
  cell: Cell;
  hasId: boolean;
}

const SQUARE = /^S([1-9]\d*)(?:\/([1-9]\d*))?$/;

/** Parse one cell code; throws on anything unknown. */
export function parseCell(code: string): ParsedCell {
  let body = code;
  let id = 0;
  let hasId = false;
  const hash = code.indexOf('#');
  if (hash >= 0) {
    body = code.slice(0, hash);
    const idText = code.slice(hash + 1);
    if (!/^[1-9]\d*$/.test(idText)) throw new Error(`bad entity id in cell code "${code}"`);
    id = Number(idText);
    hasId = true;
  }
  if (body === '.') {
    if (hasId) throw new Error(`empty cell can't carry an id: "${code}"`);
    return { cell: EMPTY, hasId };
  }
  if (body === '+')
    return { cell: { kind: 'pickup', id, type: 'ring', firedThisTurn: false }, hasId };
  if (body === 'PB') return { cell: { kind: 'piece', id, type: 'bumper' }, hasId };
  if (body === 'PM/' || body === 'PM\\')
    return { cell: { kind: 'piece', id, type: 'mirror', dir: body === 'PM/' ? '/' : '\\' }, hasId };
  const m = SQUARE.exec(body);
  if (m !== null) {
    const hp = Number(m[1]);
    const maxHp = m[2] === undefined ? hp : Number(m[2]);
    return { cell: { kind: 'block', id, type: 'square', hp, maxHp, shape: 'square' }, hasId };
  }
  throw new Error(`unknown cell code "${code}"`);
}

/** Code of a cell without its id (blocks include "/maxHp" only when hp ≠ maxHp). */
export function formatCell(c: Cell): string {
  if (c.kind === 'empty') return '.';
  if (c.kind === 'pickup' && c.type === 'ring') return '+';
  if (c.kind === 'block' && c.type === 'square') {
    return c.hp === c.maxHp ? `S${c.hp}` : `S${c.hp}/${c.maxHp}`;
  }
  if (c.kind === 'piece' && c.type === 'bumper') return 'PB';
  if (c.kind === 'piece' && c.type === 'mirror') return `PM${c.dir}`;
  throw new Error(`no code for ${c.kind} yet`);
}

/** Snapshot code: blocks always "S<hp>/<max>", every entity "#<id>" (Tech Spec §6.1). */
export function snapshotCode(c: Cell): string {
  if (c.kind === 'empty') return '.';
  if (c.kind === 'block' && c.type === 'square') return `S${c.hp}/${c.maxHp}#${c.id}`;
  return `${formatCell(c)}#${c.id}`;
}
