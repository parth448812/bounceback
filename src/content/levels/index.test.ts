// Bundled level content (Test Plan LVL-05).
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../core/index';
import { CHAPTER_NAMES, chapterOf } from './chapters';
import { LEVEL_COUNT, LEVELS, levelById, levelTitle } from './index';

describe('bundled levels', () => {
  it('LVL-05 every shipped level passes the guard; ids 1..N contiguous; rows of 9; par3 ≤ par2', () => {
    expect(LEVEL_COUNT).toBe(500);
    expect(LEVELS.map((l) => l.id)).toEqual(Array.from({ length: 500 }, (_, i) => i + 1));
    for (const l of LEVELS) {
      expect(parseLevel(l)).toEqual(l);
      for (const r of l.rows) expect(r).toHaveLength(9);
      expect(l.par3).toBeLessThanOrEqual(l.par2);
      const entries = l.rows
        .flat()
        .filter((c) => c.startsWith('PA'))
        .sort();
      const exits = l.rows
        .flat()
        .filter((c) => c.startsWith('PZ'))
        .map((c) => `PA${c.slice(2)}`)
        .sort();
      expect(entries).toEqual(exits);
    }
  });

  it('LVL-05 lookups and titles', () => {
    expect(levelById(1)?.id).toBe(1);
    expect(levelById(500)?.id).toBe(500);
    expect(levelById(0)).toBeUndefined();
    expect(levelById(501)).toBeUndefined();
    expect(levelTitle(1)).toBe('Sink the Core');
    expect(levelTitle(3)).toBe('Bumper');
    expect(levelTitle(40)).toBe('Level 40');
  });

  it('LVL-10 levels 201–500 are titled by chapter and place in it; 25–200 stay "Level n"', () => {
    expect(levelTitle(200)).toBe('Level 200');
    expect(levelTitle(201)).toBe('Steel Maze 1');
    expect(levelTitle(225)).toBe('Steel Maze 25');
    expect(levelTitle(226)).toBe('Bomb Field 1');
    expect(levelTitle(330)).toBe('Swarm 5');
    expect(levelTitle(351)).toBe('Iron Vault 1');
    expect(levelTitle(500)).toBe('Hive 25');
    expect(levelTitle(501)).toBe('Level 501');
    expect(chapterOf(200)).toBeNull();
    expect(chapterOf(476)).toEqual({ chapter: 11, name: 'Hive', index: 1 });
    expect(CHAPTER_NAMES).toHaveLength(12);
    expect(new Set(CHAPTER_NAMES).size).toBe(12);
  });
});
