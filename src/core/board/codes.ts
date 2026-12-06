// Cell codes (GDD §9.2) with snapshot extras: "/<maxHp>" and "#<id>" (Tech Spec §6.1).
import type { BlockCell, BlockType, Cell, PickupType, Shape } from '../types';
import { EMPTY } from './grid';

export interface ParsedCell {
  /** EMPTY, or a cell whose id is `id` (or 0 when the code carries none). */
  cell: Cell;
  hasId: boolean;
}

/** Blocks with HP: S, T<orientation>, B, C, M> / M<, each "<hp>[/<maxHp>]". */
const HP_BLOCK = /^(S|TNE|TNW|TSE|TSW|B|C|M>|M<)([1-9]\d*)(?:\/([1-9]\d*))?$/;
const PORTAL = /^P([AZ])([1-9]\d*)$/;

const PICKUP_CODE: Readonly<Record<string, PickupType>> = {
  '+': 'ring',
  $: 'coin',
  LH: 'laserH',
  LV: 'laserV',
  LX: 'laserX',
};
const PICKUP_OUT: Readonly<Record<PickupType, string>> = {
  ring: '+',
  coin: '$',
  laserH: 'LH',
  laserV: 'LV',
  laserX: 'LX',
};
const TRI_SHAPE: Readonly<Record<string, Shape>> = {
  TNE: 'triNE',
  TNW: 'triNW',
  TSE: 'triSE',
  TSW: 'triSW',
};
const BLOCK_PREFIX: Readonly<Record<string, BlockType>> = {
  S: 'square',
  B: 'bomb',
  C: 'cluster',
  'M>': 'moving',
  'M<': 'moving',
};

function hpBlock(prefix: string, hp: number, maxHp: number, id: number): BlockCell {
  const shape = TRI_SHAPE[prefix];
  if (shape !== undefined) return { kind: 'block', id, type: 'triangle', hp, maxHp, shape };
  const type = BLOCK_PREFIX[prefix] as BlockType;
  const b: BlockCell = { kind: 'block', id, type, hp, maxHp, shape: 'square' };
  if (type === 'moving') b.moveDir = prefix === 'M>' ? 1 : -1;
  return b;
}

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
  const pickup = PICKUP_CODE[body];
  if (pickup !== undefined)
    return { cell: { kind: 'pickup', id, type: pickup, firedThisTurn: false }, hasId };
  if (body === 'X') {
    const cell: BlockCell = {
      kind: 'block',
      id,
      type: 'steel',
      hp: Infinity,
      maxHp: Infinity,
      shape: 'square',
    };
    return { cell, hasId };
  }
  if (body === 'K' || body === 'G')
    return { cell: { kind: 'core', id, golden: body === 'G' }, hasId };
  if (body === 'PB') return { cell: { kind: 'piece', id, type: 'bumper' }, hasId };
  if (body === 'PD') return { cell: { kind: 'piece', id, type: 'booster' }, hasId };
  if (body === 'PS') return { cell: { kind: 'piece', id, type: 'splitter' }, hasId };
  if (body === 'PM/' || body === 'PM\\')
    return { cell: { kind: 'piece', id, type: 'mirror', dir: body === 'PM/' ? '/' : '\\' }, hasId };
  const p = PORTAL.exec(body);
  if (p !== null) {
    const type = p[1] === 'A' ? 'portalEntry' : 'portalExit';
    return { cell: { kind: 'piece', id, type, pair: Number(p[2]) }, hasId };
  }
  const m = HP_BLOCK.exec(body);
  if (m !== null) {
    const hp = Number(m[2]);
    const maxHp = m[3] === undefined ? hp : Number(m[3]);
    return { cell: hpBlock(m[1] as string, hp, maxHp, id), hasId };
  }
  throw new Error(`unknown cell code "${code}"`);
}

function blockPrefix(c: BlockCell): string {
  switch (c.type) {
    case 'square':
      return 'S';
    case 'triangle':
      return `T${c.shape.slice(3)}`;
    case 'bomb':
      return 'B';
    case 'cluster':
      return 'C';
    case 'moving':
      return c.moveDir === -1 ? 'M<' : 'M>';
    case 'steel':
      return 'X';
  }
}

/** Code of a cell without its id (blocks include "/maxHp" only when hp ≠ maxHp). */
export function formatCell(c: Cell): string {
  switch (c.kind) {
    case 'empty':
      return '.';
    case 'pickup':
      return PICKUP_OUT[c.type];
    case 'core':
      return c.golden ? 'G' : 'K';
    case 'block': {
      const pre = blockPrefix(c);
      if (c.type === 'steel') return pre;
      return c.hp === c.maxHp ? `${pre}${c.hp}` : `${pre}${c.hp}/${c.maxHp}`;
    }
    case 'piece':
      switch (c.type) {
        case 'bumper':
          return 'PB';
        case 'booster':
          return 'PD';
        case 'splitter':
          return 'PS';
        case 'mirror':
          return `PM${c.dir}`;
        case 'portalEntry':
          return `PA${c.pair}`;
        case 'portalExit':
          return `PZ${c.pair}`;
      }
  }
}

/** Snapshot code: blocks always "<code><hp>/<max>", every entity "#<id>" (Tech Spec §6.1). */
export function snapshotCode(c: Cell): string {
  if (c.kind === 'empty') return '.';
  if (c.kind === 'block' && c.type !== 'steel')
    return `${blockPrefix(c)}${c.hp}/${c.maxHp}#${c.id}`;
  return `${formatCell(c)}#${c.id}`;
}
