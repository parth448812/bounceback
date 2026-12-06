// Level candidates (Tech Spec §9 step 1). Pure and seeded: no Math.random, Date or trig.
import { COLS, type LevelDef, type PieceCode } from '../../src/core/index.ts';
import { chance, randInt, seedRng, type RngState } from '../../src/core/rng.ts';

/** Bottom level row's board row for generated levels (more room than the default 4). */
export const GEN_START_ROW = 3;

/** uint32 seed for level i, attempt a (FNV-1a over the two numbers' bytes). */
export function levelSeed(i: number, attempt: number): number {
  let h = 0x811c9dc5;
  for (const v of [i, attempt])
    for (let k = 0; k < 4; k++) {
      h ^= (v >>> (8 * k)) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  return h >>> 0;
}

export const genRows = (i: number): number => Math.min(24, 6 + Math.floor(i / 25));
export const genBalls = (i: number): number => 3 + Math.floor(i / 8);
export const genBaseHp = (i: number): number => Math.round(3 + 0.6 * i);
/** Block density 0.35 → 0.65 from level 25 to 100 (and capped there). */
export const genDensity = (i: number): number =>
  0.35 + 0.3 * Math.min(1, Math.max(0, (i - 25) / 75));
/** Bot win target in turns (Tech Spec §9 step 3). */
export const target = (i: number): number => Math.min(10, 4 + Math.floor((i - 25) / 20));

const QUEUE: readonly PieceCode[] = ['PB', 'PM', 'PM', 'PD', 'PA', 'PS'];

function block(rng: RngState, hp: number, steelP: number): string {
  if (chance(rng, steelP)) return 'X';
  if (chance(rng, 0.06)) return `B${Math.ceil(1.5 * hp)}`;
  if (chance(rng, 0.05)) return `C${hp}`;
  if (chance(rng, 0.15))
    return `${['TNE', 'TNW', 'TSE', 'TSW'][randInt(rng, 0, 3)] as string}${hp}`;
  return `S${hp}`;
}

function pickup(rng: RngState): string {
  const k = randInt(rng, 0, 9);
  if (k < 6) return '+';
  if (k < 8) return '$';
  return ['LH', 'LV', 'LX'][randInt(rng, 0, 2)] as string;
}

/**
 * Candidate for level i: rows 6 + floor(i/25), the Core in the top third walled in by blocks and
 * Steel with 1–3 open lanes, density 0.35 → 0.65 (half in the bottom row), base HP round(3 + 0.6i)
 * (heavy blocks 1.5×), balls 3 + floor(i/8), a queue of 2–6 pieces. par3/par2 are set after the
 * bot validates it.
 */
export function generateCandidate(i: number, attempt: number): LevelDef {
  const seed = levelSeed(i, attempt);
  const rng = seedRng(seed);
  const n = genRows(i);
  const grid: string[][] = Array.from({ length: n }, () => Array<string>(COLS).fill('.'));
  const coreRow = randInt(rng, 0, Math.max(0, Math.floor(n / 3) - 1));
  const coreCol = randInt(rng, 1, COLS - 2);
  const hp = genBaseHp(i);
  const d = genDensity(i);
  const steelP = Math.min(0.3, 0.1 + (i - 25) / 500);

  // Walls: the 8 neighbours, except 1–3 lanes (never the cell straight above, which the ceiling
  // can't feed); walls are Steel with probability 0.3.
  const ring: [number, number][] = [];
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      const r = coreRow + dr;
      const c = coreCol + dc;
      if ((dr !== 0 || dc !== 0) && r >= 0 && r < n && c >= 0 && c < COLS) ring.push([r, c]);
    }
  const lanes = randInt(rng, 1, 3);
  const open = new Set<number>();
  while (open.size < Math.min(lanes, ring.length - 1)) {
    const k = randInt(rng, 0, ring.length - 1);
    const [r] = ring[k] as [number, number];
    if (r < coreRow && open.size === 0 && ring.some(([rr]) => rr >= coreRow)) continue;
    open.add(k);
  }
  ring.forEach(([r, c], k) => {
    if (open.has(k)) return;
    (grid[r] as string[])[c] = chance(rng, 0.3) ? 'X' : `S${hp}`;
  });
  (grid[coreRow] as string[])[coreCol] = 'K';

  // Fill: blocks at density d (bottom row d/2), a few pickups; lanes and their line stay clear.
  for (let r = 0; r < n; r++)
    for (let c = 0; c < COLS; c++) {
      const row = grid[r] as string[];
      if (row[c] !== '.') continue;
      if (Math.abs(r - coreRow) <= 1 && Math.abs(c - coreCol) <= 1) continue;
      const p = r === n - 1 ? d / 2 : d;
      if (chance(rng, p))
        row[c] = block(rng, chance(rng, 0.2) ? Math.ceil(1.5 * hp) : hp, steelP / 2);
      else if (chance(rng, 0.08)) row[c] = pickup(rng);
    }

  const count = randInt(rng, 2, Math.min(6, 2 + Math.floor((i - 25) / 15) + 1));
  const pieces: PieceCode[] = [];
  for (let k = 0; k < count; k++)
    pieces.push(QUEUE[randInt(rng, 0, QUEUE.length - 1)] as PieceCode);

  return {
    id: i,
    seed,
    balls: genBalls(i),
    startRow: GEN_START_ROW,
    rows: grid,
    pieces,
    par3: 1,
    par2: 1,
  };
}
