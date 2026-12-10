// Level chapters (GDD §9.2): levels 201+ come in themed chapters of 25, each with a title. The
// themes' generation rules live in tools/levelgen/generate.ts (Tech Spec §9 "Chapters").

/** Last level on the original generator curves; chapters start after it. */
export const CURVE_END = 200;
export const CHAPTER_SIZE = 25;

/** Chapter titles in order; the themes cycle Steel, Bombs, Prism, Lasers, Lock, Swarm twice. */
export const CHAPTER_NAMES: readonly string[] = [
  'Steel Maze',
  'Bomb Field',
  'Prism',
  'Laser Grid',
  'Lockdown',
  'Swarm',
  'Iron Vault',
  'Powder Keg',
  'Glass Angles',
  'Crossfire',
  'Deep Lock',
  'Hive',
];

/** Chapter k (0-based) and the level's place in it (1–25), or null up to L200 and past the last. */
export function chapterOf(id: number): { chapter: number; name: string; index: number } | null {
  if (!Number.isInteger(id) || id <= CURVE_END) return null;
  const chapter = Math.floor((id - CURVE_END - 1) / CHAPTER_SIZE);
  const name = CHAPTER_NAMES[chapter];
  if (name === undefined) return null;
  return { chapter, name, index: ((id - CURVE_END - 1) % CHAPTER_SIZE) + 1 };
}
