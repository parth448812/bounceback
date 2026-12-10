import { describe, expect, it } from 'vitest';
import {
  CSS_TOKENS,
  DEFAULT_THEME,
  PIXI_COLOR_KEYS,
  BUILTIN_THEMES,
  SHOP_THEMES,
  THEME_IDS,
  THEMES,
  isShopTheme,
  hpTextColor,
  isThemeId,
} from './themes';

/** WCAG relative luminance of a 0xRRGGBB colour. */
function luminance(c: number): number {
  const ch = [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (ch[0] ?? 0) + 0.7152 * (ch[1] ?? 0) + 0.0722 * (ch[2] ?? 0);
}
function contrast(a: number, b: number): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}
const isColor = (x: unknown) =>
  typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 0xffffff;

describe('theme catalog (GDD §11.1)', () => {
  it('THM-01 built-ins Midnight, Sage, Sand, Origami Dusk; twelve shop themes; every token defined', () => {
    expect(BUILTIN_THEMES).toEqual(['midnight', 'sage', 'sand', 'origami']);
    expect(SHOP_THEMES).toEqual([
      'deepsea',
      'lagoon',
      'ember',
      'peach',
      'nebula',
      'lilac',
      'synthwave',
      'candy',
      'aurora',
      'arctic',
      'evergreen',
      'citrus',
    ]);
    expect(THEME_IDS).toEqual([...BUILTIN_THEMES, ...SHOP_THEMES]);
    expect(SHOP_THEMES.map((id) => THEMES[id].name)).toEqual([
      'Deep Sea',
      'Lagoon',
      'Ember',
      'Peach',
      'Nebula',
      'Lilac',
      'Synthwave',
      'Cotton Candy',
      'Aurora',
      'Arctic',
      'Evergreen',
      'Citrus',
    ]);
    // Six light/dark pairs.
    expect(SHOP_THEMES.map((id) => THEMES[id].scheme)).toEqual([
      'dark',
      'light',
      'dark',
      'light',
      'dark',
      'light',
      'dark',
      'light',
      'dark',
      'light',
      'dark',
      'light',
    ]);
    // Synthwave gives each piece its own neon colour.
    const sw = THEMES.synthwave.pixi;
    expect(new Set([sw.bumper, sw.mirror, sw.booster, sw.portal, sw.splitter]).size).toBe(5);
    expect(isShopTheme('citrus')).toBe(true);
    expect(isShopTheme('ember')).toBe(true);
    expect(isShopTheme('sage')).toBe(false);
    expect(isThemeId('lilac')).toBe(true);
    expect(DEFAULT_THEME).toBe('midnight');
    expect(BUILTIN_THEMES.map((id) => THEMES[id].name)).toEqual([
      'Midnight',
      'Sage',
      'Sand',
      'Origami Dusk',
    ]);
    expect(isThemeId('sage')).toBe(true);
    expect(isThemeId('dark')).toBe(false);
    expect(isThemeId(3)).toBe(false);
    for (const id of THEME_IDS) {
      const t = THEMES[id];
      expect(t.id).toBe(id);
      for (const k of PIXI_COLOR_KEYS) expect(isColor(t.pixi[k]), `${id}.${k}`).toBe(true);
      expect(t.pixi.blockRamp).toHaveLength(6);
      for (const c of t.pixi.blockRamp) expect(isColor(c)).toBe(true);
      expect(['mono', 'origami']).toContain(t.pixi.blockStyle);
      for (const k of CSS_TOKENS) expect(t.css[k], `${id} ${k}`).toMatch(/\S/);
      expect(Object.keys(t.css).sort()).toEqual([...CSS_TOKENS].sort());
    }
    expect(THEMES.origami.pixi.blockStyle).toBe('origami');
    expect(THEMES.midnight.pixi.blockStyle).toBe('mono');
  });

  it('THM-02 HP text keeps at least 3:1 contrast on every ramp colour', () => {
    for (const id of THEME_IDS) {
      const p = THEMES[id].pixi;
      p.blockRamp.forEach((bg, i) => {
        const ratio = contrast(hpTextColor(p, i), bg);
        expect(ratio, `${id} ramp[${i}] ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(3);
      });
    }
  });
});
