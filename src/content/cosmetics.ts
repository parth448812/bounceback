// Shop cosmetics (GDD §13, Tech Spec §7.5): ball skins, trails, and the prices of shop themes.
// Cosmetic only: nothing here touches gameplay. Pure data.
import { BUILTIN_THEMES, SHOP_THEMES, isThemeId, type ThemeId } from './themes';

export const BALL_PATTERNS = ['solid', 'ring', 'dot', 'half', 'halo'] as const;
export type BallPattern = (typeof BALL_PATTERNS)[number];

export interface BallSkin {
  id: string;
  name: string;
  price: number;
  pattern: BallPattern;
  /** Main colour; null = the theme's ball colour (Classic). */
  fill: number | null;
  /** Second colour (ring, dot, half, halo); ignored by 'solid'. */
  second: number;
}

export type TrailColor = number | 'accent' | 'ball' | 'rainbow';

export interface TrailDef {
  id: string;
  name: string;
  price: number;
  color: TrailColor;
  /** Dots in the tail (0 = no trail). */
  length: number;
}

export const DEFAULT_BALL = 'ball.classic';
export const DEFAULT_TRAIL = 'trail.none';
export const SHOP_THEME_PRICE = 300;

const ball = (
  slug: string,
  name: string,
  price: number,
  pattern: BallPattern,
  fill: number,
  second = fill,
): BallSkin => ({ id: `ball.${slug}`, name, price, pattern, fill, second });

/** The free default: a plain disc in the theme's ball colour. */
export const CLASSIC_BALL: BallSkin = {
  id: DEFAULT_BALL,
  name: 'Classic',
  price: 0,
  pattern: 'solid',
  fill: null,
  second: 0xffffff,
};
/** The free default: no trail. */
export const NO_TRAIL: TrailDef = {
  id: DEFAULT_TRAIL,
  name: 'None',
  price: 0,
  color: 'ball',
  length: 0,
};

export const BALLS: readonly BallSkin[] = [
  CLASSIC_BALL,
  ball('cherry', 'Cherry', 50, 'solid', 0xff4d5e),
  ball('lime', 'Lime', 50, 'solid', 0x9be04a),
  ball('sky', 'Sky', 50, 'solid', 0x58b7ff),
  ball('tangerine', 'Tangerine', 50, 'solid', 0xff9a3c),
  ball('bubblegum', 'Bubblegum', 100, 'ring', 0xff7ac8, 0xffd1ec),
  ball('mintdrop', 'Mint Drop', 100, 'ring', 0x3fd6a8, 0xc9f7e8),
  ball('lemon', 'Lemon', 100, 'dot', 0xffe14d, 0xff9a3c),
  ball('grape', 'Grape', 100, 'dot', 0x8f5cff, 0xe6dbff),
  ball('beachball', 'Beach Ball', 150, 'half', 0xff4d5e, 0xffffff),
  ball('ocean', 'Ocean', 150, 'half', 0x2f7bff, 0x5fe0ff),
  ball('sunset', 'Sunset', 150, 'half', 0xff8a3c, 0xff4d8d),
  ball('pine', 'Pine', 150, 'half', 0x2f9e5f, 0xc9f27a),
  ball('eclipse', 'Eclipse', 250, 'halo', 0x1a1a22, 0xffc94d),
  ball('frostbite', 'Frostbite', 250, 'halo', 0xdff6ff, 0x3f9fff),
  ball('magma', 'Magma', 250, 'halo', 0xff5a2a, 0xffd34d),
  ball('toxic', 'Toxic', 250, 'halo', 0x7cff4f, 0x1f5a12),
  ball('pearl', 'Pearl', 400, 'ring', 0xe9e1d6, 0xffffff),
  ball('obsidian', 'Obsidian', 400, 'ring', 0x1c1c22, 0x8a5cff),
  ball('gold', 'Gold', 500, 'halo', 0xffc94d, 0xfff1b0),
  ball('galaxy', 'Galaxy', 500, 'dot', 0x2a1f5c, 0xffffff),
];

const trail = (slug: string, name: string, price: number, color: TrailColor, length: number) => ({
  id: `trail.${slug}`,
  name,
  price,
  color,
  length,
});

export const TRAILS: readonly TrailDef[] = [
  NO_TRAIL,
  trail('ember', 'Ember', 100, 0xff6a3d, 6),
  trail('frost', 'Frost', 100, 0x8fd8ff, 6),
  trail('mint', 'Mint', 100, 0x5fe0b0, 6),
  trail('rose', 'Rose', 150, 0xff7ac8, 7),
  trail('violet', 'Violet', 150, 0x9a7bff, 7),
  trail('glow', 'Glow', 200, 'accent', 7),
  trail('echo', 'Echo', 200, 'ball', 7),
  trail('comet', 'Comet', 300, 0xffffff, 10),
  trail('gilded', 'Gilded', 300, 0xffcf4d, 9),
  trail('rainbow', 'Rainbow', 400, 'rainbow', 10),
];

/** Rainbow trail colours, newest dot first. */
export const RAINBOW: readonly number[] = [
  0xff4d5e, 0xff8a3c, 0xffc94d, 0xd7f04a, 0x6fe06a, 0x3fd6c4, 0x4aa8ff, 0x6a6aff, 0xa35cff,
  0xe25cd0,
];

export type CosmeticKind = 'ball' | 'trail' | 'theme';

const BALL_IDS = new Set(BALLS.map((b) => b.id));
const TRAIL_IDS = new Set(TRAILS.map((t) => t.id));

/** The kind of a cosmetic id, or null when it isn't one (`theme.<id>` covers every theme). */
export function cosmeticKind(id: string): CosmeticKind | null {
  if (BALL_IDS.has(id)) return 'ball';
  if (TRAIL_IDS.has(id)) return 'trail';
  if (id.startsWith('theme.') && isThemeId(id.slice(6))) return 'theme';
  return null;
}

export function isCosmeticId(id: unknown): id is string {
  return typeof id === 'string' && cosmeticKind(id) !== null;
}

export function ballById(id: string): BallSkin | undefined {
  return BALLS.find((b) => b.id === id);
}

export function trailById(id: string): TrailDef | undefined {
  return TRAILS.find((t) => t.id === id);
}

/** `theme.<id>` → the theme id. */
export function themeOf(id: string): ThemeId | null {
  const t = id.startsWith('theme.') ? id.slice(6) : '';
  return isThemeId(t) ? t : null;
}

export function priceOf(id: string): number | null {
  const kind = cosmeticKind(id);
  if (kind === 'ball') return ballById(id)?.price ?? null;
  if (kind === 'trail') return trailById(id)?.price ?? null;
  if (kind === 'theme') {
    const t = themeOf(id);
    return t !== null && (BUILTIN_THEMES as readonly string[]).includes(t) ? 0 : SHOP_THEME_PRICE;
  }
  return null;
}

/** Shop theme ids, as cosmetic ids. */
export const SHOP_THEME_ITEMS: readonly string[] = SHOP_THEMES.map((t) => `theme.${t}`);
