// Game Center mapping (GDD §13 RULE-META-13..16, ADR 0012, Tech Spec §7.6): pure functions from the
// save to leaderboard scores and achievement progress, plus the achievement coins and the
// one-time sign-in bonus. The app layer sends the results through the GameCenter port.
import type { GcBoardId } from '../platform/types';
import { MAX_SAVE_COUNT, type SaveV6 } from './save';

export const GC_BOARDS: readonly GcBoardId[] = [
  'bb.endless.easy',
  'bb.endless.medium',
  'bb.endless.hard',
  'bb.levels.stars',
];

/** One-time coins for the first Game Center sign-in on a device (0 turns it off, RULE-META-16). */
export const GC_SIGNIN_BONUS = 50;

const levelsCleared = (s: SaveV6) => Object.values(s.levels).filter((l) => l.stars > 0).length;
const totalStars = (s: SaveV6) => Object.values(s.levels).reduce((n, l) => n + l.stars, 0);
const bestPlayed = (s: SaveV6) =>
  Math.max(s.gameCenter.easy, s.gameCenter.medium, s.gameCenter.hard);

export interface Achievement {
  id: string;
  title: string;
  points: number;
  target: number;
  value(s: SaveV6): number;
}

const ach = (
  id: string,
  title: string,
  points: number,
  target: number,
  value: (s: SaveV6) => number,
): Achievement => ({
  id,
  title,
  points,
  target,
  value,
});

/** GDD §13, in table order (510 points). */
export const ACHIEVEMENTS: readonly Achievement[] = [
  ach('bb.ach.levels.1', 'First Core', 10, 1, levelsCleared),
  ach('bb.ach.levels.24', 'Learned the Bounce', 20, 24, levelsCleared),
  ach('bb.ach.levels.100', 'Core Breaker', 30, 100, levelsCleared),
  ach('bb.ach.levels.250', 'Deep Diver', 50, 250, levelsCleared),
  ach('bb.ach.levels.500', 'Bounceback Master', 100, 500, levelsCleared),
  ach('bb.ach.stars.300', 'Star Collector', 30, 300, totalStars),
  ach('bb.ach.stars.1500', 'Perfectionist', 100, 1500, totalStars),
  ach('bb.ach.endless.50', 'Holding On', 20, 50, bestPlayed),
  ach('bb.ach.endless.100', 'Century', 50, 100, bestPlayed),
  ach('bb.ach.hard.150', 'Iron Nerves', 100, 150, (s) => s.gameCenter.hard),
];

const percentOf = (a: Achievement, s: SaveV6) =>
  Math.min(100, Math.floor((100 * a.value(s)) / a.target));

/** GC-01, GC-03: what to submit and report for a save (idempotent; Game Center keeps the best). */
export function gcSync(s: SaveV6): {
  scores: { board: GcBoardId; value: number }[];
  progress: { id: string; percent: number }[];
} {
  const values: Record<GcBoardId, number> = {
    'bb.endless.easy': s.gameCenter.easy,
    'bb.endless.medium': s.gameCenter.medium,
    'bb.endless.hard': s.gameCenter.hard,
    'bb.levels.stars': totalStars(s),
  };
  return {
    scores: GC_BOARDS.map((board) => ({ board, value: values[board] })),
    progress: ACHIEVEMENTS.map((a) => ({ id: a.id, percent: percentOf(a, s) })),
  };
}

/** GC-06: pay every achievement at 100% that hasn't been paid; returns what was paid. */
export function payAchievements(s: SaveV6): { id: string; title: string; coins: number }[] {
  const paid: { id: string; title: string; coins: number }[] = [];
  for (const a of ACHIEVEMENTS) {
    if (s.achievementsPaid.includes(a.id) || percentOf(a, s) < 100) continue;
    s.achievementsPaid.push(a.id);
    s.coins = Math.min(MAX_SAVE_COUNT, s.coins + a.points);
    paid.push({ id: a.id, title: a.title, coins: a.points });
  }
  return paid;
}

/** GC-07: the first sign-in on this device pays `bonus` once. Returns the coins added. */
export function claimSignInBonus(s: SaveV6, bonus = GC_SIGNIN_BONUS): number {
  if (s.gameCenter.signInBonus || bonus <= 0) return 0;
  s.gameCenter.signInBonus = true;
  s.coins = Math.min(MAX_SAVE_COUNT, s.coins + bonus);
  return bonus;
}
