// Level progression (GDD RULE-LVL-05..07, §8 ability unlocks, §13 coins). Mutates the save.
import type { AbilityId } from '../core/index';
import type { SaveV5 } from './save';

/** Cumulative first-time star coins by tier: 1★ = 5, 2★ = +5, 3★ = +10 (RULE-LVL-07). */
export const STAR_COINS: readonly number[] = [0, 5, 10, 20];

/** Abilities unlocked by the first clear of a level (GDD §8). */
export const ABILITY_UNLOCKS: Readonly<Record<number, AbilityId>> = {
  10: 'shockwave',
  30: 'pierce',
};

export interface LevelWinInput {
  id: number;
  turns: number;
  stars: 1 | 2 | 3;
  /** Coins picked up during the level. */
  coinsCollected: number;
  /** Levels bundled (nothing unlocks past the last). */
  levelCount: number;
}

export interface LevelWinResult {
  /** Coins added to the save: new star tiers + coins collected. */
  coins: number;
  /** The level this clear unlocked, if any (RULE-LVL-06). */
  unlockedLevel: number | null;
  unlockedAbility: AbilityId | null;
}

export function recordLevelWin(save: SaveV5, w: LevelWinInput): LevelWinResult {
  const key = String(w.id);
  const prev = save.levels[key];
  const prevStars = prev?.stars ?? 0;
  const firstClear = prev === undefined || prevStars === 0;
  // RULE-LVL-05: best stars and best turns only improve.
  save.levels[key] = {
    stars: prevStars > w.stars ? prevStars : w.stars,
    bestTurns: prev === undefined || prevStars === 0 ? w.turns : Math.min(prev.bestTurns, w.turns),
  };
  const starCoins = Math.max(0, (STAR_COINS[w.stars] ?? 0) - (STAR_COINS[prevStars] ?? 0));
  const coins = starCoins + w.coinsCollected;
  save.coins += coins;

  let unlockedLevel: number | null = null;
  if (w.id === save.highestUnlocked && w.id < w.levelCount) {
    save.highestUnlocked = w.id + 1;
    unlockedLevel = w.id + 1;
  }
  let unlockedAbility: AbilityId | null = null;
  const ability = ABILITY_UNLOCKS[w.id];
  if (firstClear && ability !== undefined && !save.abilitiesUnlocked.includes(ability)) {
    save.abilitiesUnlocked.push(ability);
    // A new ability becomes the one runs start with, so the player sees it (RULE-ABL-01).
    save.settings.lastAbility = ability;
    unlockedAbility = ability;
  }
  return { coins, unlockedLevel, unlockedAbility };
}

/**
 * RULE-LVL-06 across updates: a save whose newest unlocked level is cleared (it was the last
 * level when cleared) opens the next one once more levels ship. Returns true if it changed.
 */
export function reconcileUnlocks(save: SaveV5, levelCount: number): boolean {
  const h = save.highestUnlocked;
  if (h >= levelCount || (save.levels[String(h)]?.stars ?? 0) === 0) return false;
  save.highestUnlocked = h + 1;
  return true;
}
