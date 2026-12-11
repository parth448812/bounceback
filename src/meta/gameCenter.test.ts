import { describe, expect, it } from 'vitest';
import { LEVEL_COUNT } from '../content/levels/index';
import { recordEndless } from './economy';
import {
  ACHIEVEMENTS,
  GC_BOARDS,
  GC_SIGNIN_BONUS,
  claimSignInBonus,
  gcSync,
  payAchievements,
} from './gameCenter';
import { defaultSave, type SaveV6 } from './save';

const fresh = (): SaveV6 => defaultSave('2026-12-11T00:00:00.000Z');

/** A save with the first `n` levels cleared at `stars` each. */
function cleared(n: number, stars: 1 | 2 | 3 = 3): SaveV6 {
  const s = fresh();
  for (let id = 1; id <= n; id++) s.levels[String(id)] = { stars, bestTurns: 3 };
  return s;
}

const percent = (s: SaveV6, id: string) => gcSync(s).progress.find((p) => p.id === id)?.percent;
const score = (s: SaveV6, board: string) => gcSync(s).scores.find((x) => x.board === board)?.value;

describe('Game Center mapping (GDD §13, RULE-META-13..16)', () => {
  it('GC-01 boards take the played bests and the total stars; a fresh save sends zeros', () => {
    expect(GC_BOARDS).toEqual([
      'bb.endless.easy',
      'bb.endless.medium',
      'bb.endless.hard',
      'bb.levels.stars',
    ]);
    const s = fresh();
    expect(gcSync(s).scores).toEqual(GC_BOARDS.map((board) => ({ board, value: 0 })));
    expect(gcSync(s).progress.every((p) => p.percent === 0)).toBe(true);
    // Endless boards read gameCenter, never endless.best*.
    s.endless.best = 900;
    s.endless.bestMedium = 800;
    s.endless.bestHard = 700;
    s.gameCenter = { easy: 31, medium: 22, hard: 13, signInBonus: false };
    s.levels = { '1': { stars: 3, bestTurns: 1 }, '2': { stars: 1, bestTurns: 5 } };
    expect(gcSync(s).scores).toEqual([
      { board: 'bb.endless.easy', value: 31 },
      { board: 'bb.endless.medium', value: 22 },
      { board: 'bb.endless.hard', value: 13 },
      { board: 'bb.levels.stars', value: 4 },
    ]);
  });

  it('GC-02 recordEndless raises the played best of its difficulty only above its value', () => {
    const s = fresh();
    recordEndless(s, 20, 0, { difficulty: 'medium' });
    expect(s.gameCenter).toEqual({ easy: 0, medium: 20, hard: 0, signInBonus: false });
    recordEndless(s, 12, 0, { difficulty: 'medium' });
    expect(s.gameCenter.medium).toBe(20);
    // A continued run records again with its final turn (prior set): it counts once, as a max.
    recordEndless(s, 35, 0, { difficulty: 'medium', prior: { score: 20, collected: 0 } });
    expect(s.gameCenter.medium).toBe(35);
    recordEndless(s, 9, 0);
    expect(s.gameCenter.easy).toBe(9);
    expect(s.gameCenter.hard).toBe(0);
  });

  it('GC-03 the ten achievements match the GDD table and report floor(100 × value / target)', () => {
    expect(ACHIEVEMENTS.map((a) => [a.id, a.title, a.points])).toEqual([
      ['bb.ach.levels.1', 'First Core', 10],
      ['bb.ach.levels.24', 'Learned the Bounce', 20],
      ['bb.ach.levels.100', 'Core Breaker', 30],
      ['bb.ach.levels.250', 'Deep Diver', 50],
      ['bb.ach.levels.500', 'Bounceback Master', 100],
      ['bb.ach.stars.300', 'Star Collector', 30],
      ['bb.ach.stars.1500', 'Perfectionist', 100],
      ['bb.ach.endless.50', 'Holding On', 20],
      ['bb.ach.endless.100', 'Century', 50],
      ['bb.ach.hard.150', 'Iron Nerves', 100],
    ]);
    expect(ACHIEVEMENTS.reduce((n, a) => n + a.points, 0)).toBe(510);
    expect(LEVEL_COUNT).toBe(500);
    const s = cleared(23, 1);
    expect(percent(s, 'bb.ach.levels.24')).toBe(95);
    expect(percent(s, 'bb.ach.levels.1')).toBe(100);
    expect(percent(s, 'bb.ach.stars.300')).toBe(7);
    // A level with 0 stars isn't cleared.
    s.levels['24'] = { stars: 0, bestTurns: 1 };
    expect(percent(s, 'bb.ach.levels.24')).toBe(95);
    // Endless achievements read the best played turn on any difficulty; Iron Nerves only Hard.
    s.gameCenter = { easy: 10, medium: 60, hard: 149, signInBonus: false };
    expect(percent(s, 'bb.ach.endless.50')).toBe(100);
    expect(percent(s, 'bb.ach.endless.100')).toBe(100);
    expect(percent(s, 'bb.ach.hard.150')).toBe(99);
    s.gameCenter.hard = 151;
    expect(percent(s, 'bb.ach.hard.150')).toBe(100);
    const all = cleared(500);
    expect(percent(all, 'bb.ach.levels.500')).toBe(100);
    expect(percent(all, 'bb.ach.stars.1500')).toBe(100);
  });

  it('GC-06 each achievement pays its points once, signed in or not', () => {
    const s = cleared(24);
    s.coins = 0;
    const paid = payAchievements(s);
    // Levels 1 and 24 cleared, and 72 stars (not 300 yet).
    expect(paid).toEqual([
      { id: 'bb.ach.levels.1', title: 'First Core', coins: 10 },
      { id: 'bb.ach.levels.24', title: 'Learned the Bounce', coins: 20 },
    ]);
    expect(s.coins).toBe(30);
    expect(s.achievementsPaid).toEqual(['bb.ach.levels.1', 'bb.ach.levels.24']);
    expect(payAchievements(s)).toEqual([]);
    expect(s.coins).toBe(30);
    // A save that meets several at once (first v6 launch) is paid for all of them together.
    const big = cleared(100);
    big.coins = 0;
    big.gameCenter.hard = 150;
    const got = payAchievements(big).map((p) => p.id);
    expect(got).toEqual([
      'bb.ach.levels.1',
      'bb.ach.levels.24',
      'bb.ach.levels.100',
      'bb.ach.stars.300',
      'bb.ach.endless.50',
      'bb.ach.endless.100',
      'bb.ach.hard.150',
    ]);
    expect(big.coins).toBe(10 + 20 + 30 + 30 + 20 + 50 + 100);
  });

  it('GC-07 the sign-in bonus pays 50 once per device', () => {
    expect(GC_SIGNIN_BONUS).toBe(50);
    const s = fresh();
    const before = s.coins;
    expect(claimSignInBonus(s)).toBe(50);
    expect(s.coins).toBe(before + 50);
    expect(s.gameCenter.signInBonus).toBe(true);
    expect(claimSignInBonus(s)).toBe(0);
    expect(s.coins).toBe(before + 50);
    // A zero bonus (the App Review kill switch) pays nothing.
    const z = fresh();
    expect(claimSignInBonus(z, 0)).toBe(0);
    expect(z.coins).toBe(before);
  });
});
