// Economy (GDD §13, RULE-META-01..03): purchases, equipping, Endless coins. Mutates the save.
import {
  DEFAULT_BALL,
  SUPPORTER_BALL,
  SUPPORTER_ITEMS,
  cosmeticKind,
  isSupporterItem,
  priceOf,
  themeOf,
} from '../content/cosmetics';
import { DEFAULT_THEME, isShopTheme, isSupporterTheme, type ThemeId } from '../content/themes';
import { MAX_ABILITY_BUYS, MAX_REWINDS, type Difficulty } from '../core/index';

export { MAX_REWINDS };
import type { SaveV6 } from './save';

export type PurchaseError = 'INSUFFICIENT_COINS' | 'ALREADY_OWNED' | 'UNKNOWN_ITEM';
export type EquipError = 'NOT_OWNED' | 'UNKNOWN_ITEM';
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

/** What the Shop needs to show an item's state. */
export interface Wallet {
  coins: number;
  owned: readonly string[];
  equipped: { ball: string; trail: string };
  theme: ThemeId;
  /** Owns the Supporter pack, and so its ball and theme (RULE-META-08). */
  supporter: boolean;
}

/** 'supporter': a Supporter item without the Supporter pack (the Shop links to it, UI-62). */
export type ItemState =
  | { kind: 'equipped' }
  | { kind: 'owned' }
  | { kind: 'supporter' }
  | { kind: 'buy'; price: number; short: number };

export function walletOf(s: SaveV6): Wallet {
  return {
    coins: s.coins,
    owned: s.cosmetics.owned,
    equipped: s.cosmetics.equipped,
    theme: s.settings.theme,
    supporter: s.purchases.supporter,
  };
}

function ownsIn(w: Pick<Wallet, 'owned' | 'supporter'>, id: string): boolean {
  const kind = cosmeticKind(id);
  if (kind === null) return false;
  // Supporter items are never stored in `owned`: the Supporter pack is the ownership.
  if (isSupporterItem(id)) return w.supporter;
  // Built-in themes are free and always owned.
  if (kind === 'theme' && !isShopTheme(id.slice(6))) return true;
  return w.owned.includes(id);
}

export function owns(s: SaveV6, id: string): boolean {
  return ownsIn({ owned: s.cosmetics.owned, supporter: s.purchases.supporter }, id);
}

/** Owned cosmetic ids for the UI: the stored list, plus the Supporter items while Supporter is owned. */
export function ownedIds(s: SaveV6): readonly string[] {
  const stored = s.cosmetics.owned.filter((id) => !isSupporterItem(id));
  return s.purchases.supporter ? [...stored, ...SUPPORTER_ITEMS] : stored;
}

/** RULE-META-18: without Supporter, an equipped Supporter ball or theme becomes Classic / Midnight. */
export function unequipSupporter(s: SaveV6): void {
  if (s.cosmetics.equipped.ball === SUPPORTER_BALL.id) s.cosmetics.equipped.ball = DEFAULT_BALL;
  if (isSupporterTheme(s.settings.theme)) s.settings.theme = DEFAULT_THEME;
}

function isEquipped(w: Wallet, id: string): boolean {
  const kind = cosmeticKind(id);
  if (kind === 'ball') return w.equipped.ball === id;
  if (kind === 'trail') return w.equipped.trail === id;
  return kind === 'theme' && themeOf(id) === w.theme;
}

export function itemState(w: Wallet, id: string): ItemState {
  if (isEquipped(w, id)) return { kind: 'equipped' };
  if (ownsIn(w, id)) return { kind: 'owned' };
  if (isSupporterItem(id)) return { kind: 'supporter' };
  const price = priceOf(id) ?? 0;
  return { kind: 'buy', price, short: Math.max(0, price - w.coins) };
}

/** RULE-META-02: equip an owned item; a theme sets the Settings theme. */
export function equip(s: SaveV6, id: string): Result<undefined, EquipError> {
  const kind = cosmeticKind(id);
  if (kind === null) return { ok: false, error: 'UNKNOWN_ITEM' };
  if (!owns(s, id)) return { ok: false, error: 'NOT_OWNED' };
  if (kind === 'ball') s.cosmetics.equipped.ball = id;
  else if (kind === 'trail') s.cosmetics.equipped.trail = id;
  else s.settings.theme = themeOf(id) ?? s.settings.theme;
  return { ok: true, value: undefined };
}

/** RULE-META-01: buy (and equip) an item. Returns the coins left. */
export function purchase(s: SaveV6, id: string): Result<{ coins: number }, PurchaseError> {
  const price = priceOf(id);
  if (price === null) return { ok: false, error: 'UNKNOWN_ITEM' };
  if (owns(s, id)) return { ok: false, error: 'ALREADY_OWNED' };
  if (s.coins < price) return { ok: false, error: 'INSUFFICIENT_COINS' };
  s.coins -= price;
  s.cosmetics.owned.push(id);
  equip(s, id);
  return { ok: true, value: { coins: s.coins } };
}

/** Coins one rewarded ad grants (RULE-META-06). */
export const AD_REWARD_COINS = 25;

/**
 * RULE-ABL-05: an ability bought with coins costs 15, +10 for each earlier buy in the run;
 * at most MAX_ABILITY_BUYS (5) buys per run, then null.
 */
export function abilityPrice(buys: number): number | null {
  return buys < MAX_ABILITY_BUYS ? 15 + 10 * buys : null;
}

/** RULE-END-06: continuing costs 50, 100, 200; at most three continues per run (then null). */
export function continuePrice(revives: number): number | null {
  return revives < 3 ? 50 * 2 ** revives : null;
}

/** RULE-TURN-08: a rewind costs 20, +10 for each earlier rewind in the run; null after five. */
export function rewindPrice(used: number): number | null {
  return used < MAX_REWINDS ? 20 + 10 * used : null;
}

/** Spend coins on a power-up, a continue or a rewind (RULE-META-05). */
export function spend(s: SaveV6, price: number): Result<{ coins: number }, 'INSUFFICIENT_COINS'> {
  if (s.coins < price) return { ok: false, error: 'INSUFFICIENT_COINS' };
  s.coins -= price;
  return { ok: true, value: { coins: s.coins } };
}

type EndlessKey = keyof SaveV6['endless'];

/** Where each difficulty keeps its best and run count (RULE-END-05). */
export const ENDLESS_STAT_KEYS: Readonly<Record<Difficulty, readonly [EndlessKey, EndlessKey]>> = {
  easy: ['best', 'runs'],
  medium: ['bestMedium', 'runsMedium'],
  hard: ['bestHard', 'runsHard'],
};

/** RULE-META-03: Endless pays one coin per ENDLESS_TURNS_PER_COIN turns reached... */
export const ENDLESS_TURNS_PER_COIN = 5;
/** ...plus each coin picked up in the run (Golden Cores included) this many times (QA-T3-16). */
export const ENDLESS_PICKUP_MULTIPLIER = 2;

const runCoins = (score: number, collected: number): number =>
  Math.floor(score / ENDLESS_TURNS_PER_COIN) + ENDLESS_PICKUP_MULTIPLIER * collected;

/**
 * RULE-META-03 / RULE-END-04: record an Endless run's end. After a continue (RULE-END-06) the
 * same run is recorded again with `prior` (the earlier recorded loss): it is not a new run, and
 * only the coins earned since are added.
 */
export function recordEndless(
  s: SaveV6,
  score: number,
  collected: number,
  o: {
    difficulty?: Difficulty | undefined;
    prior?: { score: number; collected: number } | undefined;
  } = {},
): { coins: number; best: number; newBest: boolean } {
  const coins =
    runCoins(score, collected) - (o.prior ? runCoins(o.prior.score, o.prior.collected) : 0);
  const [key, runs] = ENDLESS_STAT_KEYS[o.difficulty ?? 'easy'];
  const newBest = score > s.endless[key];
  if (!o.prior) s.endless[runs] += 1;
  if (newBest) s.endless[key] = score;
  // GC-02: the played best (Game Center) only ever moves from a run ended on this device.
  const gc = o.difficulty ?? 'easy';
  if (score > s.gameCenter[gc]) s.gameCenter[gc] = score;
  s.coins += coins;
  return { coins, best: s.endless[key], newBest };
}
