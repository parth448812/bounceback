// Level format, load-time guard, layout and stars (GDD §9.2, Tech Spec §9).
import { COLS, LEVEL_DEFAULT_START_ROW, ROWS } from '../balance';
import {
  PIECE_CODE,
  type AbilityId,
  type LevelDef,
  type PieceCode,
  type PieceType,
} from '../types';
import { parseCell } from './codes';

export class LevelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LevelError';
  }
}

const ABILITIES: readonly AbilityId[] = ['powerShot', 'shockwave', 'pierce'];
/** Highest board row a level's bottom row may start at (row 11 is the kill row). */
const MAX_START_ROW = ROWS - 2;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function posInt(o: Record<string, unknown>, key: string, min: number, where: string): number {
  const v = o[key];
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min)
    throw new LevelError(`${where}: ${key} must be an integer ≥ ${min}`);
  return v;
}

/** Level queue code → piece type (LVL-07). */
export function parseQueueCode(code: unknown): PieceType {
  if (typeof code === 'string' && Object.hasOwn(PIECE_CODE, code))
    return PIECE_CODE[code as PieceCode];
  throw new LevelError(`unknown piece queue code ${JSON.stringify(code)}`);
}

/**
 * The load-time guard (Tech Spec §9): exactly one K, paired portals, rows of 9, par3 ≤ par2,
 * valid queue codes, no "#" in cell codes. Throws LevelError naming the problem.
 */
export function parseLevel(raw: unknown): LevelDef {
  if (!isRecord(raw)) throw new LevelError('level must be an object');
  const id = posInt(raw, 'id', 1, 'level');
  const where = `level ${id}`;
  const seed = posInt(raw, 'seed', 0, where);
  const balls = posInt(raw, 'balls', 1, where);
  const startRow =
    raw.startRow === undefined ? LEVEL_DEFAULT_START_ROW : posInt(raw, 'startRow', 0, where);
  if (startRow > MAX_START_ROW)
    throw new LevelError(`${where}: startRow must be ≤ ${MAX_START_ROW}`);
  const par3 = posInt(raw, 'par3', 1, where);
  const par2 = posInt(raw, 'par2', 1, where);
  if (par3 > par2) throw new LevelError(`${where}: par3 (${par3}) must be ≤ par2 (${par2})`);

  if (!Array.isArray(raw.rows) || raw.rows.length === 0)
    throw new LevelError(`${where}: rows must be a non-empty array`);
  const rows: string[][] = [];
  let cores = 0;
  const entries = new Map<number, string>();
  const exits = new Map<number, string>();
  raw.rows.forEach((r: unknown, ri) => {
    if (!Array.isArray(r) || r.length !== COLS)
      throw new LevelError(`${where}: row ${ri} must have ${COLS} cells`);
    const out: string[] = [];
    r.forEach((code: unknown, ci) => {
      const at = `${where}, row ${ri}, col ${ci}`;
      if (typeof code !== 'string') throw new LevelError(`${at}: cell code must be a string`);
      if (code.includes('#')) throw new LevelError(`${at}: "${code}" carries an entity id`);
      let cell;
      try {
        cell = parseCell(code).cell;
      } catch {
        throw new LevelError(`${at}: unknown cell code "${code}"`);
      }
      if (cell.kind === 'core') {
        if (cell.golden) throw new LevelError(`${at}: Golden Cores never appear in levels`);
        cores++;
      } else if (
        cell.kind === 'piece' &&
        (cell.type === 'portalEntry' || cell.type === 'portalExit')
      ) {
        const map = cell.type === 'portalEntry' ? entries : exits;
        if (map.has(cell.pair)) throw new LevelError(`${at}: second "${code}"`);
        map.set(cell.pair, `${code} at row ${ri}, col ${ci}`);
      }
      out.push(code);
    });
    rows.push(out);
  });
  if (cores !== 1) throw new LevelError(`${where}: needs exactly one Core (K), found ${cores}`);
  for (const [pair, desc] of entries)
    if (!exits.has(pair)) throw new LevelError(`${where}: unpaired portal ${desc}`);
  for (const [pair, desc] of exits)
    if (!entries.has(pair)) throw new LevelError(`${where}: unpaired portal ${desc}`);

  if (!Array.isArray(raw.pieces)) throw new LevelError(`${where}: pieces must be an array`);
  const pieces: PieceCode[] = raw.pieces.map((p: unknown, i) => {
    try {
      parseQueueCode(p);
    } catch (e) {
      throw new LevelError(`${where}: pieces[${i}]: ${(e as Error).message}`);
    }
    return p as PieceCode;
  });

  const def: LevelDef = { id, seed, balls, startRow, rows, pieces, par3, par2 };
  if (raw.abilityHint !== undefined) {
    if (!ABILITIES.includes(raw.abilityHint as AbilityId))
      throw new LevelError(`${where}: unknown abilityHint ${JSON.stringify(raw.abilityHint)}`);
    def.abilityHint = raw.abilityHint as AbilityId;
  }
  return def;
}

/**
 * Board codes for a level (RULE-LVL-01): the bottom level row sits at `startRow`, rows above it
 * that don't fit on the board become hidden rows (`offRows`). Storage is (ROWS + offRows) × COLS.
 */
export function levelLayout(level: LevelDef): { codes: string[]; offRows: number } {
  const n = level.rows.length;
  const offRows = Math.max(0, n - 1 - level.startRow);
  const top = level.startRow - (n - 1); // logical row of level row 0
  const codes: string[] = [];
  for (let r = -offRows; r < ROWS; r++) {
    const row = level.rows[r - top];
    for (let c = 0; c < COLS; c++) codes.push(row?.[c] ?? '.');
  }
  return { codes, offRows };
}

/** RULE-LVL-04: ≤ par3 → 3, ≤ par2 → 2, otherwise 1. */
export function starsFor(level: Pick<LevelDef, 'par3' | 'par2'>, turnsUsed: number): 1 | 2 | 3 {
  if (turnsUsed <= level.par3) return 3;
  if (turnsUsed <= level.par2) return 2;
  return 1;
}
