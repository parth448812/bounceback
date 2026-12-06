// Economy (GDD §13, RULE-META-01..03): purchases, equipping, Endless coins. Mutates the save.
import { cosmeticKind, priceOf, themeOf } from '../content/cosmetics';
import { isShopTheme, type ThemeId } from '../content/themes';
import type { SaveV2 } from './save';

export type PurchaseError = 'INSUFFICIENT_COINS' | 'ALREADY_OWNED' | 'UNKNOWN_ITEM';
export type EquipError = 'NOT_OWNED' | 'UNKNOWN_ITEM';
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

/** What the Shop needs to show an item's state. */
export interface Wallet {
  coins: number;
  owned: readonly string[];
  equipped: { ball: string; trail: string };
  theme: ThemeId;
}

export type ItemState =
  { kind: 'equipped' } | { kind: 'owned' } | { kind: 'buy'; price: number; short: number };

export function walletOf(s: SaveV2): Wallet {
  return {
    coins: s.coins,
    owned: s.cosmetics.owned,
    equipped: s.cosmetics.equipped,
    theme: s.settings.theme,
  };
}

function ownsIn(w: Pick<Wallet, 'owned'>, id: string): boolean {
  const kind = cosmeticKind(id);
  if (kind === null) return false;
  // Built-in themes are free and always owned.
  if (kind === 'theme' && !isShopTheme(id.slice(6))) return true;
  return w.owned.includes(id);
}

export function owns(s: SaveV2, id: string): boolean {
  return ownsIn(s.cosmetics, id);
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
  const price = priceOf(id) ?? 0;
  return { kind: 'buy', price, short: Math.max(0, price - w.coins) };
}

/** RULE-META-02: equip an owned item; a theme sets the Settings theme. */
export function equip(s: SaveV2, id: string): Result<undefined, EquipError> {
  const kind = cosmeticKind(id);
  if (kind === null) return { ok: false, error: 'UNKNOWN_ITEM' };
  if (!owns(s, id)) return { ok: false, error: 'NOT_OWNED' };
  if (kind === 'ball') s.cosmetics.equipped.ball = id;
  else if (kind === 'trail') s.cosmetics.equipped.trail = id;
  else s.settings.theme = themeOf(id) ?? s.settings.theme;
  return { ok: true, value: undefined };
}

/** RULE-META-01: buy (and equip) an item. Returns the coins left. */
export function purchase(s: SaveV2, id: string): Result<{ coins: number }, PurchaseError> {
  const price = priceOf(id);
  if (price === null) return { ok: false, error: 'UNKNOWN_ITEM' };
  if (owns(s, id)) return { ok: false, error: 'ALREADY_OWNED' };
  if (s.coins < price) return { ok: false, error: 'INSUFFICIENT_COINS' };
  s.coins -= price;
  s.cosmetics.owned.push(id);
  equip(s, id);
  return { ok: true, value: { coins: s.coins } };
}

/** RULE-META-03 / RULE-END-04: record an Endless run's end. */
export function recordEndless(
  s: SaveV2,
  score: number,
  collected: number,
): { coins: number; best: number; newBest: boolean } {
  const coins = Math.floor(score / 10) + collected;
  const newBest = score > s.endless.best;
  s.endless.runs += 1;
  if (newBest) s.endless.best = score;
  s.coins += coins;
  return { coins, best: s.endless.best, newBest };
}
