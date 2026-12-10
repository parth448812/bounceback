// Bundled levels (GDD §9.2): tutorial 1–24 by hand, 25+ from `pnpm levelgen` (Tech Spec §9).
// Every level passes the load-time guard (parseLevel) when this module loads.
import { parseLevel, type LevelDef } from '../../core/index';
import generated from './levels.json';
import { chapterOf } from './chapters';
import { TUTORIAL } from './tutorial';

function build(): LevelDef[] {
  const out: LevelDef[] = TUTORIAL.map((t) =>
    parseLevel({
      id: t.id,
      seed: t.id,
      balls: t.balls,
      startRow: t.startRow,
      rows: t.rows.map((r) => r.trim().split(/\s+/)),
      pieces: t.pieces,
      par3: t.par3,
      par2: t.par2,
      abilityHint: t.abilityHint,
    }),
  );
  for (const raw of (generated as { levels: unknown[] }).levels) out.push(parseLevel(raw));
  out.forEach((l, i) => {
    if (l.id !== i + 1)
      throw new Error(`level ids must be 1..N in order: found ${l.id} at ${i + 1}`);
  });
  return out;
}

export const LEVELS: readonly LevelDef[] = build();
export const LEVEL_COUNT = LEVELS.length;

/** The level with this id, or undefined (also the restoreRun lookup). */
export function levelById(id: number): LevelDef | undefined {
  return Number.isInteger(id) && id >= 1 && id <= LEVEL_COUNT ? LEVELS[id - 1] : undefined;
}

/** Display title: the tutorial lesson, the chapter and place in it ("Steel Maze 3"), or "Level n". */
export function levelTitle(id: number): string {
  const tutorial = TUTORIAL.find((t) => t.id === id)?.title;
  if (tutorial !== undefined) return tutorial;
  const ch = id <= LEVEL_COUNT ? chapterOf(id) : null;
  return ch === null ? `Level ${id}` : `${ch.name} ${ch.index}`;
}
