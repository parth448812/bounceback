import { describe, expect, it } from 'vitest';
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
  priceOf,
  trailById,
} from './cosmetics';

const isColor = (x: unknown) =>
  typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 0xffffff;

describe('cosmetics catalog (GDD §13)', () => {
  it('COS-01 20 ball skins (50–500) and 10 trails (100–400) plus the free defaults', () => {
    expect(DEFAULT_BALL).toBe('ball.classic');
    expect(DEFAULT_TRAIL).toBe('trail.none');
    expect(BALLS[0]).toMatchObject({ id: DEFAULT_BALL, name: 'Classic', price: 0, fill: null });
    expect(TRAILS[0]).toMatchObject({ id: DEFAULT_TRAIL, name: 'None', price: 0, length: 0 });
    const skins = BALLS.slice(1);
    const trails = TRAILS.slice(1);
    expect(skins).toHaveLength(20);
    expect(trails).toHaveLength(10);
    for (const b of skins) {
      expect(b.id).toMatch(/^ball\.[a-z]+$/);
      expect(b.price).toBeGreaterThanOrEqual(50);
      expect(b.price).toBeLessThanOrEqual(500);
      expect(BALL_PATTERNS).toContain(b.pattern);
      expect(isColor(b.fill), b.id).toBe(true);
      expect(isColor(b.second), b.id).toBe(true);
    }
    for (const t of trails) {
      expect(t.id).toMatch(/^trail\.[a-z]+$/);
      expect(t.price).toBeGreaterThanOrEqual(100);
      expect(t.price).toBeLessThanOrEqual(400);
      expect(t.length).toBeGreaterThanOrEqual(1);
      expect(t.length).toBeLessThanOrEqual(10);
      expect(
        isColor(t.color) || t.color === 'accent' || t.color === 'ball' || t.color === 'rainbow',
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
