// Bundled level content (Test Plan LVL-05).
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../../core/index';
import { LEVEL_COUNT, LEVELS, levelById, levelTitle } from './index';

describe('bundled levels', () => {
  it('LVL-05 every shipped level passes the guard; ids 1..N contiguous; rows of 9; par3 ≤ par2', () => {
    expect(LEVEL_COUNT).toBe(100);
    expect(LEVELS.map((l) => l.id)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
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
    expect(levelById(100)?.id).toBe(100);
    expect(levelById(0)).toBeUndefined();
    expect(levelById(101)).toBeUndefined();
    expect(levelTitle(1)).toBe('Sink the Core');
    expect(levelTitle(3)).toBe('Bumper');
    expect(levelTitle(40)).toBe('Level 40');
  });
});
