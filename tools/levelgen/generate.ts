// Level candidates (Tech Spec §9 step 1). Pure and seeded: no Math.random, Date or trig.
import { COLS, type LevelDef, type PieceCode } from '../../src/core/index.ts';
import { chance, randInt, seedRng, type RngState } from '../../src/core/rng.ts';
import {
  CHAPTER_NAMES,
  CHAPTER_SIZE,
  CURVE_END,
  chapterOf as chapterSlot,
} from '../../src/content/levels/chapters.ts';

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

export { CURVE_END };

// Up to L200 the size grows fast; past it slowly, so late levels stay quick to simulate and the
// difficulty comes from the chapter themes instead of bigger numbers.
export const genRows = (i: number): number =>
  i <= CURVE_END
    ? Math.min(24, 6 + Math.floor(i / 25))
    : Math.min(16, 14 + Math.floor((i - CURVE_END) / 100));
export const genBalls = (i: number): number =>
  i <= CURVE_END ? 3 + Math.floor(i / 8) : 28 + Math.floor((i - CURVE_END) / 25);
export const genBaseHp = (i: number): number =>
  i <= CURVE_END ? Math.round(3 + 0.6 * i) : 123 + Math.floor((i - CURVE_END) / 5);
/** Block density 0.35 → 0.65 from level 25 to 100 (and capped there). */
export const genDensity = (i: number): number =>
  0.35 + 0.3 * Math.min(1, Math.max(0, (i - 25) / 75));
/** Bot win target in turns (Tech Spec §9 step 3). */
export const target = (i: number): number => Math.min(10, 4 + Math.floor((i - 25) / 20));

const QUEUE: readonly PieceCode[] = ['PB', 'PM', 'PM', 'PD', 'PA', 'PS'];

/** How a chapter changes the candidate mix. The base mix is levels 25–200's (no chapter). */
export interface Theme {
  /** Chapter title shown in the game ("Steel Maze 3"). */
  name: string;
  /** Block Steel chance multiplier (base: half of steelP). */
  steel: number;
  /** Chance a Core wall is Steel (base 0.3). */
  wallSteel: number;
  bomb: number;
  cluster: number;
  triangle: number;
  /** Pickup chance per empty cell (base 0.08). */
  pickup: number;
  /** Pickup roll (0–9): below `ring` → ring, below `coin` → coin, else laser. */
  ring: number;
  coin: number;
  /** Max open lanes into the Core (base 3). */
  lanes: number;
  /** A piece the queue always holds. */
  piece: PieceCode | null;
}

const BASE: Theme = {
  name: '',
  steel: 1,
  wallSteel: 0.3,
  bomb: 0.06,
  cluster: 0.05,
  triangle: 0.15,
  pickup: 0.08,
  ring: 6,
  coin: 8,
  lanes: 3,
  piece: null,
};

type Twist = Pick<Theme, 'piece'> & Partial<Theme>;
const STEEL: Twist = { steel: 2, wallSteel: 0.6, piece: 'PM' };
const BOMBS: Twist = { bomb: 0.2, piece: 'PB' };
const PRISM: Twist = { triangle: 0.45, piece: 'PM' };
const LASERS: Twist = { pickup: 0.16, ring: 4, coin: 5, piece: 'PD' };
const LOCK: Twist = { lanes: 1, piece: 'PA' };
const SWARM: Twist = { cluster: 0.2, piece: 'PS' };

const TWISTS: readonly Twist[] = [STEEL, BOMBS, PRISM, LASERS, LOCK, SWARM];

/** Chapters of 25 from level 201: the six twists in order, twice (CHAPTER_NAMES). */
export const CHAPTERS: readonly Theme[] = CHAPTER_NAMES.map((name, k) => ({
  ...BASE,
  ...(TWISTS[k % TWISTS.length] as Twist),
  name,
}));

/** Last generated level (12 chapters after L200 → 500). */
export const LAST_LEVEL = CURVE_END + CHAPTERS.length * CHAPTER_SIZE;

/** The chapter theme of level i (null up to L200 and past the last chapter). */
export function themeOf(i: number): Theme | null {
  const slot = chapterSlot(i);
  return slot === null ? null : (CHAPTERS[slot.chapter] ?? null);
}

function block(rng: RngState, hp: number, steelP: number, t: Theme): string {
  if (chance(rng, steelP)) return 'X';
  if (chance(rng, t.bomb)) return `B${Math.ceil(1.5 * hp)}`;
  if (chance(rng, t.cluster)) return `C${hp}`;
  if (chance(rng, t.triangle))
    return `${['TNE', 'TNW', 'TSE', 'TSW'][randInt(rng, 0, 3)] as string}${hp}`;
  return `S${hp}`;
}

function pickup(rng: RngState, t: Theme): string {
  const k = randInt(rng, 0, 9);
  if (k < t.ring) return '+';
  if (k < t.coin) return '$';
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
  const t = themeOf(i) ?? BASE;

  // Walls: the 8 neighbours, except 1–3 lanes (never the cell straight above, which the ceiling
  // can't feed); walls are Steel with probability 0.3.
  const ring: [number, number][] = [];
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      const r = coreRow + dr;
      const c = coreCol + dc;
      if ((dr !== 0 || dc !== 0) && r >= 0 && r < n && c >= 0 && c < COLS) ring.push([r, c]);
    }
  const lanes = randInt(rng, 1, t.lanes);
  const open = new Set<number>();
  while (open.size < Math.min(lanes, ring.length - 1)) {
    const k = randInt(rng, 0, ring.length - 1);
    const [r] = ring[k] as [number, number];
    if (r < coreRow && open.size === 0 && ring.some(([rr]) => rr >= coreRow)) continue;
    open.add(k);
  }
  ring.forEach(([r, c], k) => {
    if (open.has(k)) return;
    (grid[r] as string[])[c] = chance(rng, t.wallSteel) ? 'X' : `S${hp}`;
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
        row[c] = block(rng, chance(rng, 0.2) ? Math.ceil(1.5 * hp) : hp, (t.steel * steelP) / 2, t);
      else if (chance(rng, t.pickup)) row[c] = pickup(rng, t);
    }

  const count = randInt(rng, 2, Math.min(6, 2 + Math.floor((i - 25) / 15) + 1));
  const pieces: PieceCode[] = [];
  for (let k = 0; k < count; k++)
    pieces.push(QUEUE[randInt(rng, 0, QUEUE.length - 1)] as PieceCode);
  // A chapter's piece: replaces the last draw when the queue lacks it (no extra RNG draws).
  if (t.piece !== null && !pieces.includes(t.piece)) pieces[pieces.length - 1] = t.piece;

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
