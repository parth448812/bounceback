import { describe, expect, it } from 'vitest';
import { TRAIL_SHAPES, trailShapeSvg } from './art';
import {
  BALLS,
  BALL_PATTERNS,
  DEFAULT_BALL,
  DEFAULT_TRAIL,
  RAINBOW,
  SHOP_THEME_PRICE,
  TRAILS,
  ballById,
  cosmeticKind,
  isCosmeticId,
  SUPPORTER_BALL,
  SUPPORTER_ITEMS,
  isSupporterItem,
  priceOf,
  trailById,
} from './cosmetics';
import { SUPPORTER_THEMES, THEMES, isShopTheme, isSupporterTheme } from './themes';

const isColor = (x: unknown) =>
  typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 0xffffff;

describe('cosmetics catalog (GDD §13)', () => {
  it('COS-01 56 ball skins (50–750) and 34 trails (100–500) plus the free defaults', () => {
    expect(DEFAULT_BALL).toBe('ball.classic');
    expect(DEFAULT_TRAIL).toBe('trail.none');
    expect(BALLS[0]).toMatchObject({ id: DEFAULT_BALL, name: 'Classic', price: 0, fill: null });
    expect(TRAILS[0]).toMatchObject({ id: DEFAULT_TRAIL, name: 'None', price: 0, length: 0 });
    // Sold for coins: everything but Classic and the Supporter ball (COS-04).
    const skins = BALLS.slice(1).filter((b) => b.supporter !== true);
    const trails = TRAILS.slice(1);
    expect(skins).toHaveLength(56);
    expect(trails).toHaveLength(34);
    for (const b of skins) {
      expect(b.id).toMatch(/^ball\.[a-z]+$/);
      expect(b.price).toBeGreaterThanOrEqual(50);
      expect(b.price).toBeLessThanOrEqual(750);
      expect(BALL_PATTERNS).toContain(b.pattern);
      expect(isColor(b.fill), b.id).toBe(true);
      expect(isColor(b.second), b.id).toBe(true);
    }
    for (const t of trails) {
      expect(t.id).toMatch(/^trail\.[a-z]+$/);
      expect(t.price).toBeGreaterThanOrEqual(100);
      expect(t.price).toBeLessThanOrEqual(500);
      expect(t.length).toBeGreaterThanOrEqual(1);
      expect(t.length).toBeLessThanOrEqual(10);
      expect(
        isColor(t.color) ||
          t.color === 'accent' ||
          t.color === 'ball' ||
          t.color === 'rainbow' ||
          (Array.isArray(t.color) && t.color.length > 0 && t.color.every(isColor)),
        t.id,
      ).toBe(true);
    }
    for (const list of [BALLS, TRAILS]) {
      const ids = list.map((x) => x.id);
      const names = list.map((x) => x.name);
      expect(new Set(ids).size).toBe(ids.length);
      expect(new Set(names).size).toBe(names.length);
    }
    expect(RAINBOW).toHaveLength(10);
    for (const c of RAINBOW) expect(isColor(c)).toBe(true);
  });

  it('COS-01 ids: kinds, lookups and prices', () => {
    expect(cosmeticKind('ball.cherry')).toBe('ball');
    expect(cosmeticKind('trail.comet')).toBe('trail');
    expect(cosmeticKind('theme.ember')).toBe('theme');
    expect(cosmeticKind('theme.sage')).toBe('theme');
    expect(cosmeticKind('ball.nope')).toBeNull();
    expect(cosmeticKind('theme.bogus')).toBeNull();
    expect(cosmeticKind('cherry')).toBeNull();
    expect(isCosmeticId('ball.classic')).toBe(true);
    expect(isCosmeticId('ball.default')).toBe(false);
    expect(ballById('ball.cherry')?.name).toBe('Cherry');
    expect(trailById('trail.rainbow')?.color).toBe('rainbow');
    expect(priceOf('ball.cherry')).toBe(50);
    expect(priceOf('ball.gold')).toBe(500);
    expect(priceOf('trail.rainbow')).toBe(400);
    expect(priceOf('theme.ember')).toBe(SHOP_THEME_PRICE);
    expect(SHOP_THEME_PRICE).toBe(300);
    expect(priceOf('theme.midnight')).toBe(0);
    expect(priceOf('ball.nope')).toBeNull();
  });
});

/** Elements and numbers in a piece of SVG markup. */
function svgParts(markup: string): { tags: string[]; numbers: number[] } {
  const tags = [...markup.matchAll(/<([a-z]+)\b/g)].map((m) => m[1] ?? '');
  const geo = [...markup.matchAll(/\b(cx|cy|r|x|y|width|height|points|d)="([^"]*)"/g)]
    .map((m) => m[2] ?? '')
    .join(' ');
  const numbers = [...geo.matchAll(/-?\d*\.?\d+(?:e-?\d+)?/g)].map((m) => Number(m[0]));
  return { tags, numbers };
}

describe('cosmetic art (GDD §13, Tech Spec §7.5)', () => {
  it('COS-02 art skins: simple SVG inside the -32…32 box; spin or face', () => {
    // 36 shop art skins and the Supporter ball (COS-04).
    const art = BALLS.filter((b) => b.pattern === 'art');
    expect(art).toHaveLength(37);
    for (const b of art) {
      expect(b.art, b.id).toBeTruthy();
      const { tags, numbers } = svgParts(b.art ?? '');
      expect(tags.length, b.id).toBeGreaterThan(0);
      for (const t of tags) expect(['circle', 'path', 'polygon', 'rect'], b.id).toContain(t);
      for (const n of numbers) {
        expect(Number.isFinite(n), b.id).toBe(true);
        expect(Math.abs(n), `${b.id} ${n}`).toBeLessThanOrEqual(32);
      }
      expect(b.art, b.id).not.toMatch(/transform=/);
      expect((b.spin ?? 0) >= 0, b.id).toBe(true);
    }
    expect(ballById('ball.eyeball')?.face).toBe(true);
    expect(ballById('ball.shuriken')?.spin).toBeGreaterThan(1);
    expect(ballById('ball.yinyang')?.name).toBe('Yin Yang');
    // The 2026-12-10 batch: ninja blades, faces and a 750-coin top tier.
    expect(ballById('ball.compass')?.face).toBe(true);
    expect(ballById('ball.ladybug')?.face).toBe(true);
    expect(ballById('ball.starblade')?.spin).toBeGreaterThan(1);
    expect(ballById('ball.chakram')?.spin).toBeGreaterThan(1);
    expect(ballById('ball.blackhole')?.price).toBe(750);
    // Every art skin draws its own picture (none falls back to the plain disc).
    const arts = art.map((b) => b.art);
    expect(new Set(arts).size).toBe(arts.length);
  });

  it('COS-02 trail shapes: white SVG for each shape; shaped trails use known shapes', () => {
    expect(TRAIL_SHAPES).toContain('dot');
    for (const shape of TRAIL_SHAPES) {
      const svg = trailShapeSvg(shape, '#ffffff');
      const { tags, numbers } = svgParts(svg);
      expect(tags.length, shape).toBeGreaterThan(0);
      for (const n of numbers) expect(Math.abs(n), `${shape} ${n}`).toBeLessThanOrEqual(32);
      expect(svg, shape).toMatch(/#ffffff/);
      expect(trailShapeSvg(shape, '#123456'), shape).not.toMatch(/#ffffff/);
    }
    const shaped = TRAILS.filter((t) => (t.shape ?? 'dot') !== 'dot');
    expect(shaped).toHaveLength(24);
    for (const t of TRAILS) expect(TRAIL_SHAPES, t.id).toContain(t.shape ?? 'dot');
    expect(trailById('trail.inferno')?.face).toBe(true);
    expect(trailById('trail.lightning')?.zigzag).toBeGreaterThan(0);
    for (const shape of [
      'petal',
      'leaf',
      'note',
      'diamond',
      'coin',
      'paw',
      'feather',
      'chevron',
      'clover',
      'hex',
      'crescent',
    ] as const)
      expect(TRAIL_SHAPES).toContain(shape);
    expect(trailById('trail.paws')).toMatchObject({ shape: 'paw', face: true });
    expect(trailById('trail.warp')).toMatchObject({ shape: 'chevron', face: true });
    expect(trailById('trail.wisp')?.shape).toBe('glow');
    // Every shape draws something different.
    const svgs = TRAIL_SHAPES.map((sh) => trailShapeSvg(sh, '#ffffff'));
    expect(new Set(svgs).size).toBe(svgs.length);
  });
});

describe('Supporter items (GDD §13, RULE-META-08)', () => {
  it('COS-04 the Prism Opal ball and the Gilded theme are Supporter items, never sold for coins', () => {
    expect(SUPPORTER_ITEMS).toEqual(['ball.supporter-prism', 'theme.supporter-gilded']);
    expect(SUPPORTER_BALL).toMatchObject({
      id: 'ball.supporter-prism',
      name: 'Prism Opal',
      pattern: 'art',
      supporter: true,
      spin: 0.35,
    });
    expect(ballById('ball.supporter-prism')).toBe(SUPPORTER_BALL);
    expect(BALLS.filter((b) => b.supporter === true)).toEqual([SUPPORTER_BALL]);
    expect(SUPPORTER_THEMES).toEqual(['supporter-gilded']);
    expect(THEMES['supporter-gilded']).toMatchObject({ name: 'Gilded', scheme: 'dark' });
    expect(isSupporterTheme('supporter-gilded')).toBe(true);
    expect(isSupporterTheme('ember')).toBe(false);
    expect(isShopTheme('supporter-gilded')).toBe(false);
    for (const id of SUPPORTER_ITEMS) {
      expect(isCosmeticId(id), id).toBe(true);
      expect(isSupporterItem(id), id).toBe(true);
      // No coin price: only the Supporter pack unlocks them.
      expect(priceOf(id), id).toBeNull();
    }
    expect(cosmeticKind('ball.supporter-prism')).toBe('ball');
    expect(cosmeticKind('theme.supporter-gilded')).toBe('theme');
    expect(isSupporterItem('ball.cherry')).toBe(false);
    expect(isSupporterItem('theme.ember')).toBe(false);
    expect(isSupporterItem('theme.midnight')).toBe(false);
  });

  it('COS-04 Prism Opal reads in play: a violet keyline, saturated fire and a lavender main colour', () => {
    const art = SUPPORTER_BALL.art ?? '';
    // The outer keyline holds the silhouette on light and dark boards alike.
    expect(art).toMatch(/r="30\.\d*" fill="none" stroke="#5b3fc4" stroke-width="3/);
    // Opal fire in the Supporter colours, mostly opaque so it survives at ~10 pt.
    for (const c of ['#4fe0ff', '#ff6fd2', '#ffc93c', '#8f6bff'])
      expect(art, c).toContain(`fill="${c}"`);
    const ops = [...art.matchAll(/fill-opacity="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(ops.length).toBeGreaterThan(0);
    // Not a pale pearl: the main colour (launch marker, Echo trail) is a mid lavender.
    expect(SUPPORTER_BALL.fill).toBe(0xb59cff);
  });
});

describe('cosmetic names (Roadmap M8 IP check)', () => {
  // Names that are registered trademarks or franchise names; cosmetics must not use them.
  const RESERVED =
    /\b(smiley|pac-?man|pok[eé]mon|pikachu|mario|sonic|minecraft|fortnite|nerf|frisbee|hello kitty|lego)\b/i;

  it('COS-03 no ball or trail name uses a reserved trademark name', () => {
    const names = [...BALLS, ...TRAILS].map((c) => c.name);
    expect(names.filter((n) => RESERVED.test(n))).toEqual([]);
  });

  it('COS-03 the renamed smiley ball keeps its id so saves still own it', () => {
    expect(ballById('ball.smiley')?.name).toBe('Sunny Face');
  });
});
