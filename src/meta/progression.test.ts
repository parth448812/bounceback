// Level progression (GDD RULE-LVL-05..07, §8 ability unlocks; Test Plan ECO-01..04).
import { describe, expect, it } from 'vitest';
import { defaultSave } from './save';
import { reconcileUnlocks, recordLevelWin } from './progression';

const fresh = () => ({ ...defaultSave('2026-12-06T00:00:00.000Z'), coins: 0 });
const win = (id: number, turns: number, stars: 1 | 2 | 3, coinsCollected = 0) => ({
  id,
  turns,
  stars,
  coinsCollected,
  levelCount: 100,
});

describe('level progression', () => {
  it('ECO-01 star coins are paid once per tier: 1★ (+5) then 3★ (+15) = 20; repeating 3★ gives 0', () => {
    const s = fresh();
    expect(recordLevelWin(s, win(1, 5, 1)).coins).toBe(5);
    expect(recordLevelWin(s, win(1, 2, 3)).coins).toBe(15);
    expect(recordLevelWin(s, win(1, 2, 3)).coins).toBe(0);
    expect(s.coins).toBe(20);
    // Coins picked up during the level are added on top every time (RULE-LVL-07).
    expect(recordLevelWin(s, win(1, 2, 3, 2)).coins).toBe(2);
    expect(s.coins).toBe(22);
    const t = fresh();
    expect(recordLevelWin(t, win(1, 3, 2)).coins).toBe(10);
  });

  it('ECO-02 best stars and best turns never decrease', () => {
    const s = fresh();
    recordLevelWin(s, win(1, 3, 2));
    recordLevelWin(s, win(1, 6, 1));
    expect(s.levels['1']).toEqual({ stars: 2, bestTurns: 3 });
    recordLevelWin(s, win(1, 2, 3));
    expect(s.levels['1']).toEqual({ stars: 3, bestTurns: 2 });
  });

  it('ECO-03 clearing level n unlocks n+1 (never past the last level, never backwards)', () => {
    const s = fresh();
    expect(s.highestUnlocked).toBe(1);
    expect(recordLevelWin(s, win(1, 2, 3)).unlockedLevel).toBe(2);
    expect(s.highestUnlocked).toBe(2);
    expect(recordLevelWin(s, win(1, 2, 3)).unlockedLevel).toBeNull();
    s.highestUnlocked = 100;
    expect(recordLevelWin(s, win(100, 7, 3)).unlockedLevel).toBeNull();
    expect(s.highestUnlocked).toBe(100);
  });

  it('ECO-04 Shockwave unlocks at the first clear of level 10, Pierce at 30', () => {
    const s = fresh();
    expect(recordLevelWin(s, win(9, 3, 3)).unlockedAbility).toBeNull();
    expect(recordLevelWin(s, win(10, 3, 3)).unlockedAbility).toBe('shockwave');
    expect(recordLevelWin(s, win(10, 3, 3)).unlockedAbility).toBeNull();
    expect(recordLevelWin(s, win(30, 3, 3)).unlockedAbility).toBe('pierce');
    expect(s.abilitiesUnlocked).toEqual(['powerShot', 'shockwave', 'pierce']);
  });

  it('LVL-09 a cleared newest level unlocks the next once more levels ship; nothing past the last', () => {
    const s = fresh();
    for (let id = 1; id <= 100; id++) recordLevelWin(s, win(id, 3, 2));
    // Cleared level 100 when it was the last one: nothing unlocked past it.
    expect(s.highestUnlocked).toBe(100);
    expect(s.levels['100']?.stars).toBe(2);
    expect(reconcileUnlocks(s, 100)).toBe(false);
    expect(s.highestUnlocked).toBe(100);
    // An update ships levels 101–200: level 101 opens.
    expect(reconcileUnlocks(s, 200)).toBe(true);
    expect(s.highestUnlocked).toBe(101);
    expect(reconcileUnlocks(s, 200)).toBe(false);
    // Not cleared yet: stays put.
    const t = fresh();
    expect(reconcileUnlocks(t, 200)).toBe(false);
    expect(t.highestUnlocked).toBe(1);
  });
});
