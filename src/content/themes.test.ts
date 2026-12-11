import { describe, expect, it } from 'vitest';
import {
  CSS_TOKENS,
  type CssToken,
  DEFAULT_THEME,
  PIXI_COLOR_KEYS,
  BUILTIN_THEMES,
  SHOP_THEMES,
  SUPPORTER_THEMES,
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
    // The Supporter theme (COS-04) joins the catalog last; only the Supporter pack unlocks it.
    expect(SUPPORTER_THEMES).toEqual(['supporter-gilded']);
    expect(THEME_IDS).toEqual([...BUILTIN_THEMES, ...SHOP_THEMES, ...SUPPORTER_THEMES]);
    expect(THEME_IDS).toHaveLength(17);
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
    // Gilded: black and gold, blocks warming from bronze to bright gold, holo-cyan accent.
    const g = THEMES['supporter-gilded'];
    expect(g.pixi.blockRamp).toEqual([0x3d2c22, 0x6a4620, 0x9c6a1c, 0xcf9526, 0xf5c242, 0xffe9a6]);
    expect(g.pixi.accent).toBe(0x9ff3ff);
    expect(g.pixi.coin).toBe(0xffd66b);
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

  it('THM-04 every text/background pair the UI uses reaches 4.5:1 in every theme', () => {
    const hexes = (v: string) =>
      (v.match(/#[0-9a-f]{6}/gi) ?? []).map((h) => parseInt(h.slice(1), 16));
    const one = (v: string) => {
      const [c] = hexes(v);
      if (c === undefined || hexes(v).length !== 1) throw new Error(`not one colour: ${v}`);
      return c;
    };
    const fails: string[] = [];
    for (const id of THEME_IDS) {
      const c = THEMES[id].css;
      const stops = hexes(c['--bg']);
      expect(stops.length, `${id} --bg stops`).toBeGreaterThanOrEqual(2);
      const panel = one(c['--panel']);
      // [text token, surfaces it is drawn on]
      const pairs: [CssToken, number[]][] = [
        ['--fg', stops],
        ['--muted', stops],
        ['--accent-ink', stops],
        ['--danger-ink', stops],
        ['--on-panel', [panel]],
        ['--muted-on-panel', [panel]],
        ['--accent-ink-on-panel', [panel]],
        ['--danger-ink-on-panel', [panel]],
        ['--on-accent', [one(c['--accent'])]],
        ['--danger-fill', [0xffffff]], // white labels on it
        // Small text on fills: the Levels tile (the Shop tile is an accent fill) and the Easy thumb of the difficulty switch.
        ['--ramp-ink-3', [one(c['--tile'])]],
        ['--ramp-ink-4', [one(c['--seg-easy'])]],
      ];
      for (const [tok, bgs] of pairs)
        for (const bg of bgs) {
          const r = contrast(one(c[tok]), bg);
          if (r < 4.5) fails.push(`${id} ${tok} on #${bg.toString(16)}: ${r.toFixed(2)}`);
        }
    }
    expect(fails).toEqual([]);
  });

  it('THM-04 colours that already read are kept: Midnight looks the same; Origami Dusk cards take dark ink', () => {
    const m = THEMES.midnight.css;
    expect([m['--accent'], m['--accent-ink'], m['--accent-ink-on-panel']]).toEqual([
      '#ffb454',
      '#ffb454',
      '#ffb454',
    ]);
    expect([m['--muted'], m['--fg'], m['--on-panel'], m['--danger']]).toEqual([
      '#8a95b8',
      '#e9eeff',
      '#e9eeff',
      '#ff6b6b',
    ]);
    // Origami Dusk's cream cards take dark plum ink, its dusk sky keeps light text.
    const o = THEMES.origami.css;
    expect(luminance(parseInt(o['--on-panel'].slice(1), 16))).toBeLessThan(0.1);
    expect(luminance(parseInt(o['--muted-on-panel'].slice(1), 16))).toBeLessThan(0.2);
    expect(luminance(parseInt(o['--fg'].slice(1), 16))).toBeGreaterThan(0.7);
  });
});
