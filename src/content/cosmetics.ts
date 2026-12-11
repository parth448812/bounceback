// Shop cosmetics (GDD §13, Tech Spec §7.5): ball skins, trails, and the prices of shop themes.
// Cosmetic only: nothing here touches gameplay. Pure data.
import { ballArt, type TrailShape } from './art';
import {
  BUILTIN_THEMES,
  SHOP_THEMES,
  SUPPORTER_THEMES,
  isSupporterTheme,
  isThemeId,
  type ThemeId,
} from './themes';

export const BALL_PATTERNS = ['solid', 'ring', 'dot', 'half', 'halo', 'art'] as const;
export type BallPattern = (typeof BALL_PATTERNS)[number];

export interface BallSkin {
  id: string;
  name: string;
  price: number;
  pattern: BallPattern;
  /** Main colour; null = the theme's ball colour (Classic). */
  fill: number | null;
  /** Second colour (ring, dot, half, halo); ignored by 'solid' and 'art'. */
  second: number;
  /** 'art' skins: SVG markup in a −32…32 box (content/art.ts). */
  art?: string;
  /** Turns per second while flying (none under Reduced motion). */
  spin?: number;
  /** Rotate to face the direction of travel (the Eyeball). */
  face?: boolean;
  /** Unlocked only by the Supporter pack (RULE-META-08); never sold for coins. */
  supporter?: true;
}

export type TrailColor = number | 'accent' | 'ball' | 'rainbow' | readonly number[];

export interface TrailDef {
  id: string;
  name: string;
  price: number;
  color: TrailColor;
  /** Dots in the tail (0 = no trail). */
  length: number;
  /** Shape of each dot (default 'dot'). */
  shape?: TrailShape;
  /** Older dots get bigger (smoke, bubbles). */
  grow?: boolean;
  /** Turns per second. */
  spin?: number;
  /** Sideways scatter in world units. */
  drift?: number;
  /** Alternating sideways offset in world units (a bolt). */
  zigzag?: number;
  /** Twinkle. */
  flicker?: boolean;
  /** Point back along the path (flames). */
  face?: boolean;
  /** Scale multiplier (default 1). */
  size?: number;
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

/** An art skin; `fill` is its main colour (the launch marker and Echo trail use it). */
function art(
  slug: string,
  name: string,
  price: number,
  fill: number,
  o: { spin?: number; face?: boolean } = {},
): BallSkin {
  return {
    id: `ball.${slug}`,
    name,
    price,
    pattern: 'art',
    fill,
    second: fill,
    art: ballArt(slug),
    ...o,
  };
}

/** The Supporter ball (GDD §13, RULE-META-08): owned only while the Supporter pack is. */
export const SUPPORTER_BALL: BallSkin = {
  ...art('supporter-prism', 'Prism Opal', 0, 0xb59cff, { spin: 0.35 }),
  supporter: true,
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
  // Art skins (GDD §13): spin in turns per second.
  art('tennis', 'Tennis', 150, 0xd8f03f, { spin: 0.6 }),
  art('smiley', 'Sunny Face', 200, 0xffd43b),
  art('bullseye', 'Bullseye', 200, 0xe03131),
  art('eightball', '8-Ball', 250, 0x16181d, { spin: 0.5 }),
  art('basketball', 'Basketball', 250, 0xf08a24, { spin: 0.6 }),
  art('watermelon', 'Watermelon', 250, 0xff4d6d, { spin: 0.5 }),
  art('yinyang', 'Yin Yang', 300, 0x16181d, { spin: 0.5 }),
  art('soccer', 'Soccer', 300, 0xf8f9fa, { spin: 0.6 }),
  art('donut', 'Donut', 300, 0xff7ab8, { spin: 0.4 }),
  art('moon', 'Moon', 300, 0xe9ecef, { spin: 0.2 }),
  art('flower', 'Flower', 300, 0xff8fab, { spin: 0.5 }),
  art('eyeball', 'Eyeball', 350, 0x339af0, { face: true }),
  art('sun', 'Sun', 350, 0xffa94d, { spin: 0.3 }),
  art('shuriken', 'Shuriken', 400, 0xced4da, { spin: 2.5 }),
  art('planet', 'Planet', 400, 0xf59f4c),
  art('gem', 'Gem', 400, 0x4dabf7, { spin: 0.6 }),
  art('fireball', 'Fireball', 450, 0xff6b2b, { spin: 1 }),
  art('atom', 'Atom', 450, 0x7fd8ff, { spin: 0.8 }),
  art('saw', 'Saw Blade', 500, 0xadb5bd, { spin: 3 }),
  art('vortex', 'Vortex', 600, 0xb197fc, { spin: 1.2 }),
  // 2026-12-10 batch (GDD §13).
  art('cookie', 'Cookie', 200, 0xe0a96d, { spin: 0.3 }),
  art('volleyball', 'Volleyball', 200, 0xffd43b, { spin: 0.6 }),
  art('pizza', 'Pizza', 250, 0xffd166, { spin: 0.4 }),
  art('orange', 'Orange', 250, 0xff922b, { spin: 0.5 }),
  art('kiwi', 'Kiwi', 250, 0x94c94a, { spin: 0.5 }),
  art('peppermint', 'Peppermint', 300, 0xe03131, { spin: 1.2 }),
  art('ladybug', 'Ladybug', 300, 0xe03131, { face: true }),
  art('earth', 'Earth', 350, 0x1c7ed6, { spin: 0.2 }),
  art('pinwheel', 'Pinwheel', 350, 0xffd43b, { spin: 2 }),
  art('compass', 'Compass', 400, 0xc9a227, { face: true }),
  art('cog', 'Cog', 400, 0xf2b84b, { spin: 1 }),
  art('disco', 'Disco Ball', 400, 0xdee2e6, { spin: 0.6 }),
  art('hypno', 'Hypno', 500, 0x7048e8, { spin: 1.5 }),
  art('starblade', 'Star Blade', 500, 0xced4da, { spin: 3 }),
  art('chakram', 'Chakram', 600, 0xffd43b, { spin: 2.5 }),
  art('blackhole', 'Black Hole', 750, 0xff922b, { spin: 1 }),
  SUPPORTER_BALL,
];

const trail = (
  slug: string,
  name: string,
  price: number,
  color: TrailColor,
  length: number,
  fx: Omit<TrailDef, 'id' | 'name' | 'price' | 'color' | 'length'> = {},
): TrailDef => ({ id: `trail.${slug}`, name, price, color, length, ...fx });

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
  // Shaped trails (GDD §13).
  trail('sparkle', 'Sparkle', 250, [0xffffff, 0xffe066, 0xfff3bf], 9, {
    shape: 'spark',
    drift: 7,
    flicker: true,
    size: 1.1,
  }),
  trail('bubbles', 'Bubbles', 250, 0x9be7ff, 8, { shape: 'ring', grow: true, drift: 5 }),
  trail('smoke', 'Smoke', 250, [0xdee2e6, 0xadb5bd, 0x868e96], 9, {
    shape: 'puff',
    grow: true,
    size: 1.2,
  }),
  trail('pixel', 'Pixel', 300, [0x8ce99a, 0x51cf66, 0x2b8a3e], 8, { shape: 'square', size: 0.8 }),
  trail('hearts', 'Hearts', 300, [0xff6b9d, 0xff8fab, 0xf06595], 7, {
    shape: 'heart',
    drift: 4,
  }),
  trail('confetti', 'Confetti', 350, 'rainbow', 10, {
    shape: 'confetti',
    spin: 1.5,
    drift: 8,
    size: 0.8,
  }),
  trail('stardust', 'Stardust', 350, [0xffd43b, 0xb197fc, 0x66d9e8], 9, {
    shape: 'star',
    spin: 0.8,
  }),
  trail('snowfall', 'Snowfall', 350, [0xffffff, 0xd0ebff], 8, {
    shape: 'snow',
    spin: 0.4,
    drift: 6,
  }),
  trail(
    'inferno',
    'Inferno',
    400,
    [0xffe066, 0xffc078, 0xff922b, 0xff6b2b, 0xf03e3e, 0xc92a2a],
    10,
    {
      shape: 'flame',
      face: true,
      flicker: true,
      size: 1.25,
    },
  ),
  trail('lightning', 'Lightning', 450, [0xffffff, 0x74c0fc, 0xd0ebff], 10, {
    shape: 'spark',
    zigzag: 9,
    flicker: true,
    size: 0.9,
  }),
  trail('shurikens', 'Shuriken', 450, [0xced4da, 0x868e96], 6, { shape: 'shuriken', spin: 3 }),
  trail('neon', 'Neon', 500, 'accent', 10, { shape: 'glow', size: 1.6 }),
  // 2026-12-10 batch (GDD §13).
  trail('petals', 'Petals', 250, [0xffc9de, 0xffa8c5, 0xfff0f6], 9, {
    shape: 'petal',
    spin: 0.6,
    drift: 7,
    size: 0.9,
  }),
  trail('autumn', 'Autumn', 250, [0xff922b, 0xf76707, 0xfab005, 0xe03131], 9, {
    shape: 'leaf',
    spin: 0.5,
    drift: 7,
  }),
  trail('paws', 'Paw Prints', 300, [0xf8f9fa, 0xdee2e6], 6, {
    shape: 'paw',
    face: true,
    zigzag: 5,
  }),
  trail('feathers', 'Feathers', 300, [0xffffff, 0xe7f5ff, 0xd0bfff], 8, {
    shape: 'feather',
    face: true,
    drift: 4,
  }),
  trail('honeycomb', 'Honeycomb', 300, [0xffd43b, 0xfab005, 0xf59f00], 8, {
    shape: 'hex',
    grow: true,
    size: 0.9,
  }),
  trail('melody', 'Melody', 350, [0xb197fc, 0x74c0fc, 0xff8fab, 0x63e6be], 7, {
    shape: 'note',
    drift: 6,
    flicker: true,
  }),
  trail('clover', 'Lucky Clover', 350, [0x69db7c, 0x40c057, 0x8ce99a], 8, {
    shape: 'clover',
    spin: 0.5,
    drift: 5,
  }),
  trail('moonbeam', 'Moonbeam', 350, [0xfff3bf, 0xd0ebff, 0xe5dbff], 8, {
    shape: 'crescent',
    spin: 0.3,
    flicker: true,
  }),
  trail('crystals', 'Crystals', 400, [0x99e9f2, 0xd0bfff, 0xffffff, 0x74c0fc], 9, {
    shape: 'diamond',
    spin: 0.5,
    flicker: true,
    drift: 5,
  }),
  trail('warp', 'Warp', 450, 'accent', 8, { shape: 'chevron', face: true, size: 1.1 }),
  trail('jackpot', 'Jackpot', 500, [0xffd43b, 0xfab005, 0xffe066], 9, {
    shape: 'coin',
    spin: 1.5,
    drift: 5,
    flicker: true,
  }),
  trail('wisp', 'Wisp', 500, [0x63e6be, 0x38d9a9, 0x74c0fc, 0xb197fc, 0xe599f7], 10, {
    shape: 'glow',
    drift: 4,
    size: 1.5,
  }),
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

/** Supporter items, as cosmetic ids: owned only while `purchases.supporter` is (RULE-META-08). */
export const SUPPORTER_ITEMS: readonly string[] = [
  SUPPORTER_BALL.id,
  ...SUPPORTER_THEMES.map((t) => `theme.${t}`),
];

export function isSupporterItem(id: string): boolean {
  return id === SUPPORTER_BALL.id || (id.startsWith('theme.') && isSupporterTheme(id.slice(6)));
}

/** Coins an item costs; null for unknown ids and Supporter items (not sold for coins). */
export function priceOf(id: string): number | null {
  if (isSupporterItem(id)) return null;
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
