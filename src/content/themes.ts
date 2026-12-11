// Themes (GDD §11.1, §13; Tech Spec §7.5): one catalog feeds the Pixi renderer and the DOM UI.
// Four free built-ins, twelve shop themes and the Supporter theme. Pure data plus colour math; no imports.

export type BuiltinThemeId = 'midnight' | 'sage' | 'sand' | 'origami';
export type ShopThemeId =
  | 'deepsea'
  | 'lagoon'
  | 'ember'
  | 'peach'
  | 'nebula'
  | 'lilac'
  | 'synthwave'
  | 'candy'
  | 'aurora'
  | 'arctic'
  | 'evergreen'
  | 'citrus';
/** Unlocked only by the Supporter pack (GDD §13, RULE-META-08); never sold for coins. */
export type SupporterThemeId = 'supporter-gilded';
export type ThemeId = BuiltinThemeId | ShopThemeId | SupporterThemeId;
export const BUILTIN_THEMES: readonly BuiltinThemeId[] = ['midnight', 'sage', 'sand', 'origami'];
/** Sold in the Shop: six light/dark pairs. */
export const SHOP_THEMES: readonly ShopThemeId[] = [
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
];
export const SUPPORTER_THEMES: readonly SupporterThemeId[] = ['supporter-gilded'];
export const THEME_IDS: readonly ThemeId[] = [
  ...BUILTIN_THEMES,
  ...SHOP_THEMES,
  ...SUPPORTER_THEMES,
];
export const DEFAULT_THEME: ThemeId = 'midnight';

export const PIXI_COLOR_KEYS = [
  'board',
  'slot',
  'frame',
  'danger',
  'text',
  'ball',
  'bonusBall',
  'guide',
  'ring',
  'coin',
  'laser',
  'core',
  'steel',
  'steelMark',
  'bumper',
  'mirror',
  'booster',
  'portal',
  'splitter',
  'valid',
  'invalid',
  'accent',
  'hpLight',
  'hpDark',
  'shadow',
] as const;
export type PixiColorKey = (typeof PIXI_COLOR_KEYS)[number];

export type PixiTheme = Record<PixiColorKey, number> & {
  /** Block colour by HP tier: 1, 2–3, 4–7, 8–15, 16–31, 32+. */
  blockRamp: readonly [number, number, number, number, number, number];
  blockStyle: 'mono' | 'origami';
  shadowAlpha: number;
  /** Alpha of the white top highlight on mono blocks. */
  highlightAlpha: number;
};

export const CSS_TOKENS = [
  '--bg',
  '--panel',
  '--on-panel',
  '--muted-on-panel',
  '--fg',
  '--muted',
  '--accent',
  '--accent-ink',
  '--accent-ink-on-panel',
  '--danger-ink',
  '--danger-ink-on-panel',
  '--danger-fill',
  '--on-accent',
  '--danger',
  '--focus',
  '--overlay',
  '--piece-bumper',
  '--piece-mirror',
  '--piece-booster',
  '--piece-portal',
  '--piece-splitter',
  '--ball',
  '--font-display',
  '--ramp-1',
  '--ramp-2',
  '--ramp-3',
  '--ramp-4',
  '--ramp-ink-1',
  '--ramp-ink-2',
  '--ramp-ink-3',
  '--ramp-ink-4',
  '--tile',
  '--seg-easy',
] as const;
export type CssToken = (typeof CSS_TOKENS)[number];

export interface Theme {
  id: ThemeId;
  name: string;
  /** 'light' themes use dark text on light surfaces. */
  scheme: 'dark' | 'light';
  pixi: PixiTheme;
  css: Record<CssToken, string>;
}

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const SANS = "'Fredoka', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const SERIF = "ui-serif, 'New York', Georgia, serif";
/** Origami Dusk's sky: indigo to a deep sunset rose, dark enough for its cream text (THM-04). */
const ORIGAMI_SKY = 'linear-gradient(#2a1f5c 0%, #4f3278 45%, #7e3a6a 78%, #9a3f55 100%)';
/** Origami's cream card, and the same card at 80% over the sky (Shop tabs, see-through chips). */
const ORIGAMI_CARD = [0xfffaf0, 0xd5cfd5];
const ORIGAMI_RAMP: PixiTheme['blockRamp'] = [
  0x7fd6c4, 0xf4c46e, 0xf08c64, 0xe25c78, 0x9664be, 0x4660aa,
];

/** Ramp steps 1–4 and their readable text colours, for DOM decorations (Home). */
function rampTokens(
  ramp: PixiTheme['blockRamp'],
  hpLight: number,
  hpDark: number,
): Record<
  | '--ramp-1'
  | '--ramp-2'
  | '--ramp-3'
  | '--ramp-4'
  | '--ramp-ink-1'
  | '--ramp-ink-2'
  | '--ramp-ink-3'
  | '--ramp-ink-4'
  | '--tile'
  | '--seg-easy',
  string
> {
  const inkOf = (i: number) => pickText(ramp[i] ?? ramp[0], hpLight, hpDark);
  // Fills that carry small text (Home tiles, the Easy thumb) move away from their ink until it reads.
  const under = (bg: number, ink: number) =>
    hex(inkFor(bg, [ink], luminance(ink) > 0.5 ? 0x000000 : 0xffffff, SHEEN_TARGET));
  return {
    '--ramp-1': hex(ramp[1]),
    '--ramp-2': hex(ramp[2]),
    '--ramp-3': hex(ramp[3]),
    '--ramp-4': hex(ramp[4]),
    '--ramp-ink-1': hex(inkOf(1)),
    '--ramp-ink-2': hex(inkOf(2)),
    '--ramp-ink-3': hex(inkOf(3)),
    '--ramp-ink-4': hex(inkOf(4)),
    '--tile': under(ramp[3], inkOf(3)),
    '--seg-easy': under(ramp[4], inkOf(4)),
  };
}

/** Text inks for a mono theme (GDD §11.1, THM-04): each text colour reaches 4.5:1 on its surface. */
function textInks(o: {
  scheme: 'dark' | 'light';
  bg: string;
  panel: number;
  fg: number;
  muted: number;
  accent: number;
  onAccent: number;
  danger: number;
}): Record<
  | '--on-panel'
  | '--muted-on-panel'
  | '--fg'
  | '--muted'
  | '--accent'
  | '--accent-ink'
  | '--accent-ink-on-panel'
  | '--on-accent'
  | '--danger'
  | '--danger-ink'
  | '--danger-ink-on-panel'
  | '--danger-fill',
  string
> {
  const sky = bgStops(o.bg);
  const away = o.scheme === 'light' ? 0x000000 : 0xffffff;
  // Accent buttons: keep the label, deepen (or lift) the fill just enough for it.
  const fill = inkFor(
    o.accent,
    [o.onAccent],
    luminance(o.onAccent) > 0.5 ? 0x000000 : 0xffffff,
    FILL_TARGET,
  );
  // Cards are often see-through over the sky, and hero cards glow in the accent: inks read on all.
  const card = [o.panel, mix(o.panel, o.accent, 0.22), ...sky];
  const ink = (c: number, on: readonly number[]) => hex(inkFor(c, on, away, INK_TARGET));
  return {
    '--fg': ink(o.fg, sky),
    '--on-panel': ink(o.fg, card),
    '--muted': ink(o.muted, sky),
    '--muted-on-panel': ink(o.muted, card),
    '--accent': hex(fill),
    '--accent-ink': ink(o.accent, sky),
    '--accent-ink-on-panel': ink(o.accent, card),
    '--on-accent': hex(o.onAccent),
    '--danger': hex(o.danger),
    '--danger-ink': ink(o.danger, sky),
    '--danger-ink-on-panel': ink(o.danger, [o.panel, ...sky]),
    '--danger-fill': hex(dangerFill(o.danger)),
  };
}

/** The red behind white labels (Danger banner, Yes, reset): the theme's danger, deepened to read. */
function dangerFill(danger: number): number {
  return inkFor(danger, [0xffffff], 0x000000, FILL_TARGET);
}

/** The colour stops of a CSS gradient (or a single colour) as 0xRRGGBB. */
function bgStops(css: string): number[] {
  return (css.match(/#[0-9a-f]{6}/gi) ?? []).map((h) => parseInt(h.slice(1), 16));
}

/** Mix `a` toward `b` by t (0..1). */
function mix(a: number, b: number, t: number): number {
  const ch = (sh: number) => Math.round(((a >> sh) & 0xff) * (1 - t) + ((b >> sh) & 0xff) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

function contrast(a: number, b: number): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/**
 * `color` moved toward `toward` in 2% steps until it reaches 4.5:1 on every surface; a colour that
 * already passes comes back unchanged, so a theme keeps its own hue wherever it reads.
 */
export function inkFor(
  color: number,
  surfaces: readonly number[],
  toward: number,
  min = TEXT_CONTRAST,
): number {
  for (let t = 0; t <= 1; t += 0.02) {
    const c = mix(color, toward, t);
    if (surfaces.every((s) => contrast(c, s) >= min)) return c;
  }
  return toward;
}

/** Inks aim a little above 4.5:1 so screens that tint the sky or the cards still pass. */
const INK_TARGET = 5;
/** Fills under labels get more room: buttons carry price pills, tiles and thumbs a sheen. */
const FILL_TARGET = 5.5;
const SHEEN_TARGET = 6;

/** WCAG AA for body text. */
export const TEXT_CONTRAST = 4.5;

function mono(o: {
  id: ThemeId;
  name: string;
  scheme: 'dark' | 'light';
  bg: string;
  panel: number;
  board: number;
  slot: number;
  frame: number;
  ramp: PixiTheme['blockRamp'];
  fg: number;
  muted: number;
  piece: number;
  accent: number;
  onAccent: number;
  danger: number;
  coin: number;
  steel: number;
  steelMark: number;
  hpLight: number;
  hpDark: number;
  ball: number;
  shadow: number;
  shadowAlpha: number;
  highlightAlpha: number;
  /** Per-piece colours (Synthwave); default: every piece in `piece`. */
  pieces?: { bumper: number; mirror: number; booster: number; portal: number; splitter: number };
}): Theme {
  const pc = o.pieces ?? {
    bumper: o.piece,
    mirror: o.piece,
    booster: o.piece,
    portal: o.piece,
    splitter: o.piece,
  };
  return {
    id: o.id,
    name: o.name,
    scheme: o.scheme,
    pixi: {
      board: o.board,
      slot: o.slot,
      frame: o.frame,
      danger: o.danger,
      text: o.fg,
      ball: o.ball,
      bonusBall: o.accent,
      guide: o.piece,
      ring: o.piece,
      coin: o.coin,
      laser: o.danger,
      core: o.accent,
      steel: o.steel,
      steelMark: o.steelMark,
      bumper: pc.bumper,
      mirror: pc.mirror,
      booster: pc.booster,
      portal: pc.portal,
      splitter: pc.splitter,
      valid: o.accent,
      invalid: o.danger,
      accent: o.accent,
      hpLight: o.hpLight,
      hpDark: o.hpDark,
      shadow: o.shadow,
      blockRamp: o.ramp,
      blockStyle: 'mono',
      shadowAlpha: o.shadowAlpha,
      highlightAlpha: o.highlightAlpha,
    },
    css: {
      '--bg': o.bg,
      '--panel': hex(o.panel),
      ...textInks(o),
      '--focus': hex(o.accent),
      '--overlay': o.scheme === 'dark' ? 'rgba(5, 8, 20, 0.7)' : 'rgba(40, 40, 40, 0.35)',
      '--piece-bumper': hex(pc.bumper),
      '--piece-mirror': hex(pc.mirror),
      '--piece-booster': hex(pc.booster),
      '--piece-portal': hex(pc.portal),
      '--piece-splitter': hex(pc.splitter),
      '--ball': hex(o.ball),
      '--font-display': SANS,
      ...rampTokens(o.ramp, o.hpLight, o.hpDark),
    },
  };
}

export const THEMES: Record<ThemeId, Theme> = {
  midnight: mono({
    id: 'midnight',
    name: 'Midnight',
    scheme: 'dark',
    bg: 'radial-gradient(120% 80% at 50% 0%, #1b2440, #0b0f1c)',
    panel: 0x1a2238,
    board: 0x111729,
    slot: 0x161d33,
    frame: 0x232c47,
    ramp: [0x24304f, 0x2e3d66, 0x3b4e82, 0x5068a6, 0x6f88c7, 0x9db2e6],
    fg: 0xe9eeff,
    muted: 0x8a95b8,
    piece: 0xc9d5f5,
    accent: 0xffb454,
    onAccent: 0x1a1206,
    danger: 0xff6b6b,
    coin: 0xffb454,
    steel: 0x0b0f1c,
    steelMark: 0x2a3554,
    hpLight: 0xf2f5ff,
    hpDark: 0x0f1420,
    ball: 0xffffff,
    shadow: 0x000000,
    shadowAlpha: 0.45,
    highlightAlpha: 0.1,
  }),
  sage: mono({
    id: 'sage',
    name: 'Sage',
    scheme: 'light',
    bg: 'linear-gradient(#eef3ec, #dfe8dc)',
    panel: 0xffffff,
    board: 0xf7faf5,
    slot: 0xedf2ea,
    frame: 0xdbe5d7,
    ramp: [0xd3e0cf, 0xb5cbb0, 0x93b18d, 0x6f9370, 0x4f7556, 0x33543d],
    fg: 0x2b4233,
    muted: 0x6f8574,
    piece: 0x2b4233,
    accent: 0xff6f4f,
    onAccent: 0x2a1208,
    danger: 0xe5533a,
    coin: 0xe8a530,
    steel: 0xcfd6cc,
    steelMark: 0xf7faf5,
    hpLight: 0xffffff,
    hpDark: 0x2b4233,
    ball: 0x2b4233,
    shadow: 0x2b4233,
    shadowAlpha: 0.16,
    highlightAlpha: 0.3,
  }),
  sand: mono({
    id: 'sand',
    name: 'Sand',
    scheme: 'light',
    bg: 'linear-gradient(#f7efe5, #efe2d2)',
    panel: 0xffffff,
    board: 0xfbf6ef,
    slot: 0xf3eadf,
    frame: 0xe8dccd,
    ramp: [0xecd9c3, 0xe2bf9b, 0xd39b6f, 0xbd774b, 0x9a5434, 0x6e3923],
    fg: 0x5a3420,
    muted: 0x9a7c66,
    piece: 0x5a3420,
    accent: 0x1f8a8a,
    onAccent: 0xffffff,
    danger: 0xd9553b,
    coin: 0xe0a33a,
    steel: 0xe0d6ca,
    steelMark: 0xfbf6ef,
    hpLight: 0xfff8f0,
    hpDark: 0x5a3420,
    ball: 0x5a3420,
    shadow: 0x5a3420,
    shadowAlpha: 0.16,
    highlightAlpha: 0.3,
  }),
  origami: {
    id: 'origami',
    name: 'Origami Dusk',
    scheme: 'dark',
    pixi: {
      board: 0x2a2052,
      slot: 0x30265c,
      frame: 0x5b4a8a,
      danger: 0xff5a6e,
      text: 0xfff1d6,
      ball: 0xfff6e0,
      bonusBall: 0xffcf6b,
      guide: 0xffe9b0,
      ring: 0x7fd6c4,
      coin: 0xffcf6b,
      laser: 0xff8aa2,
      core: 0xffcf6b,
      steel: 0x464a60,
      steelMark: 0x2f3247,
      bumper: 0xff8aa2,
      mirror: 0xeef6ff,
      booster: 0xff8a64,
      portal: 0x9a7be0,
      splitter: 0x7fd6c4,
      valid: 0x7fd6c4,
      invalid: 0xff5a6e,
      accent: 0xffcf6b,
      hpLight: 0xfffaf0,
      hpDark: 0x241c4a,
      shadow: 0x0b0820,
      blockRamp: ORIGAMI_RAMP,
      blockStyle: 'origami',
      shadowAlpha: 0.5,
      highlightAlpha: 0,
    },
    css: {
      '--bg': ORIGAMI_SKY,
      // Cream paper cards take dark plum ink; the dusk sky keeps light text (THM-04).
      '--panel': '#fffaf0',
      '--on-panel': '#241c4a',
      '--muted-on-panel': hex(inkFor(0x7a6a9a, ORIGAMI_CARD, 0x000000, INK_TARGET)),
      '--accent-ink-on-panel': hex(inkFor(0xb07a10, ORIGAMI_CARD, 0x000000, INK_TARGET)),
      '--danger-ink-on-panel': hex(inkFor(0xd9485c, ORIGAMI_CARD, 0x000000, INK_TARGET)),
      '--fg': hex(inkFor(0xfff1d6, bgStops(ORIGAMI_SKY), 0xffffff, INK_TARGET)),
      '--muted': hex(inkFor(0xd9c7e8, bgStops(ORIGAMI_SKY), 0xffffff, INK_TARGET)),
      '--accent': '#ffcf6b',
      '--accent-ink': hex(inkFor(0xffcf6b, bgStops(ORIGAMI_SKY), 0xffffff, INK_TARGET)),
      '--on-accent': '#241c4a',
      '--danger': '#ff5a6e',
      '--danger-ink': hex(inkFor(0xff6b7e, bgStops(ORIGAMI_SKY), 0xffffff, INK_TARGET)),
      '--danger-fill': hex(dangerFill(0xff5a6e)),
      '--focus': '#ffcf6b',
      '--overlay': 'rgba(20, 12, 45, 0.7)',
      '--piece-bumper': '#e25c78',
      '--piece-mirror': '#7a8fa8',
      '--piece-booster': '#f08c64',
      '--piece-portal': '#9a7be0',
      '--piece-splitter': '#3fae98',
      '--ball': '#fff6e0',
      '--font-display': SERIF,
      ...rampTokens(ORIGAMI_RAMP, 0xfffaf0, 0x241c4a),
    },
  },
  deepsea: mono({
    id: 'deepsea',
    name: 'Deep Sea',
    scheme: 'dark',
    bg: 'radial-gradient(120% 80% at 50% 0%, #123440, #06141a)',
    panel: 0x12303a,
    board: 0x0b2027,
    slot: 0x0f2830,
    frame: 0x1a3b45,
    ramp: [0x15414a, 0x1b5a63, 0x22747c, 0x2b9198, 0x46b3b5, 0x7fd8d2],
    fg: 0xe4fbf8,
    muted: 0x7fa8ad,
    piece: 0xbdeee9,
    accent: 0xff7f66,
    onAccent: 0x2a0c06,
    danger: 0xff5f6d,
    coin: 0xffc65c,
    steel: 0x061215,
    steelMark: 0x1d3d45,
    hpLight: 0xf2fffd,
    hpDark: 0x06201f,
    ball: 0xffffff,
    shadow: 0x000000,
    shadowAlpha: 0.45,
    highlightAlpha: 0.1,
  }),
  lagoon: mono({
    id: 'lagoon',
    name: 'Lagoon',
    scheme: 'light',
    bg: 'linear-gradient(#e8f7f7, #d3eeee)',
    panel: 0xffffff,
    board: 0xf4fbfb,
    slot: 0xe6f4f4,
    frame: 0xcfe6e6,
    ramp: [0xc9ecea, 0x9fdcd9, 0x6fc4c2, 0x3fa3a4, 0x237f84, 0x135a60],
    fg: 0x0f4a50,
    muted: 0x5f8f93,
    piece: 0x0f4a50,
    accent: 0xf2762e,
    onAccent: 0x2a1206,
    danger: 0xe5533a,
    coin: 0xe8a530,
    steel: 0xcde0e0,
    steelMark: 0xf4fbfb,
    hpLight: 0xffffff,
    hpDark: 0x0f4a50,
    ball: 0x0f4a50,
    shadow: 0x0f4a50,
    shadowAlpha: 0.16,
    highlightAlpha: 0.3,
  }),
  ember: mono({
    id: 'ember',
    name: 'Ember',
    scheme: 'dark',
    bg: 'radial-gradient(120% 80% at 50% 0%, #2e1b17, #110b0a)',
    panel: 0x2a1d1a,
    board: 0x1a1211,
    slot: 0x221815,
    frame: 0x3a2823,
    ramp: [0x4a2620, 0x6e2f24, 0x9a3b26, 0xc4502a, 0xe67430, 0xffa245],
    fg: 0xfff0e6,
    muted: 0xb08f84,
    piece: 0xffd9c4,
    accent: 0xffd45a,
    onAccent: 0x2a1a06,
    danger: 0xff4d5e,
    coin: 0xffd45a,
    steel: 0x0d0908,
    steelMark: 0x3a2823,
    hpLight: 0xfff6ef,
    hpDark: 0x2a0f08,
    ball: 0xffffff,
    shadow: 0x000000,
    shadowAlpha: 0.5,
    highlightAlpha: 0.08,
  }),
  peach: mono({
    id: 'peach',
    name: 'Peach',
    scheme: 'light',
    bg: 'linear-gradient(#fff1ea, #fbe0d4)',
    panel: 0xffffff,
    board: 0xfff8f4,
    slot: 0xfcece4,
    frame: 0xf3d9cc,
    ramp: [0xfbd5c8, 0xf6b3a6, 0xec8b86, 0xd9646f, 0xb8445a, 0x8a2c47],
    fg: 0x5c2340,
    muted: 0x9c6c7c,
    piece: 0x5c2340,
    accent: 0x7a3e9d,
    onAccent: 0xffffff,
    danger: 0xd9443b,
    coin: 0xe8a530,
    steel: 0xead8cf,
    steelMark: 0xfff8f4,
    hpLight: 0xffffff,
    hpDark: 0x5c2340,
    ball: 0x5c2340,
    shadow: 0x5c2340,
    shadowAlpha: 0.16,
    highlightAlpha: 0.3,
  }),
  nebula: mono({
    id: 'nebula',
    name: 'Nebula',
    scheme: 'dark',
    bg: 'radial-gradient(120% 80% at 50% 0%, #2c1944, #0e0717)',
    panel: 0x24163a,
    board: 0x170e26,
    slot: 0x1d1230,
    frame: 0x33224f,
    ramp: [0x35204f, 0x4a2b6e, 0x633a92, 0x8150b5, 0xa676d4, 0xd0a8f0],
    fg: 0xf3eaff,
    muted: 0x9c8ab8,
    piece: 0xe0d0ff,
    accent: 0x5fe0b0,
    onAccent: 0x062a1d,
    danger: 0xff6b8a,
    coin: 0xffc65c,
    steel: 0x0a0612,
    steelMark: 0x33224f,
    hpLight: 0xfaf5ff,
    hpDark: 0x1a0b2e,
    ball: 0xffffff,
    shadow: 0x000000,
    shadowAlpha: 0.5,
    highlightAlpha: 0.1,
  }),
  lilac: mono({
    id: 'lilac',
    name: 'Lilac',
    scheme: 'light',
    bg: 'linear-gradient(#f4effb, #e7dcf5)',
    panel: 0xffffff,
    board: 0xfaf7fe,
    slot: 0xf0e9f9,
    frame: 0xe0d3f0,
    ramp: [0xe2d4f4, 0xc8b0ea, 0xa98ad8, 0x8a66c2, 0x6a47a3, 0x4a2e7a],
    fg: 0x3a2466,
    muted: 0x7f6f9c,
    piece: 0x3a2466,
    accent: 0x1f9a8f,
    onAccent: 0xffffff,
    danger: 0xd9443b,
    coin: 0xe0a33a,
    steel: 0xdcd3e8,
    steelMark: 0xfaf7fe,
    hpLight: 0xffffff,
    hpDark: 0x3a2466,
    ball: 0x3a2466,
    shadow: 0x3a2466,
    shadowAlpha: 0.16,
    highlightAlpha: 0.3,
  }),
  synthwave: mono({
    id: 'synthwave',
    name: 'Synthwave',
    scheme: 'dark',
    bg: 'linear-gradient(#140726 0%, #2b0b45 55%, #5a1050 85%, #8a2a4a 100%)',
    panel: 0x2a1146,
    board: 0x16082b,
    slot: 0x1d0b36,
    frame: 0x4a1f6e,
    ramp: [0x3a1560, 0x5e1a85, 0x8e1f95, 0xc22a86, 0xf04a7a, 0xff9a6b],
    fg: 0xfbeaff,
    muted: 0xb08fcc,
    piece: 0x5ef2ff,
    accent: 0x5ef2ff,
    onAccent: 0x07202a,
    danger: 0xff4d6d,
    coin: 0xffd23f,
    steel: 0x0c0418,
    steelMark: 0x4a1f6e,
    hpLight: 0xfff5fb,
    hpDark: 0x1a0626,
    ball: 0xffffff,
    shadow: 0x000000,
    shadowAlpha: 0.5,
    highlightAlpha: 0.12,
    pieces: {
      bumper: 0xff4fa3,
      mirror: 0x5ef2ff,
      booster: 0xffd23f,
      portal: 0xb388ff,
      splitter: 0x7dffb0,
    },
  }),
  candy: mono({
    id: 'candy',
    name: 'Cotton Candy',
    scheme: 'light',
    bg: 'linear-gradient(#fdeefa, #e6f2ff)',
    panel: 0xffffff,
    board: 0xfdf8ff,
    slot: 0xf5ecfb,
    frame: 0xe6d8f2,
    ramp: [0xd6ecff, 0xbfd6ff, 0xcdb6ff, 0xe39be0, 0xe0679f, 0xa83d78],
    fg: 0x3d2c5e,
    muted: 0x86789f,
    piece: 0x3d2c5e,
    accent: 0x1f8fd6,
    onAccent: 0xffffff,
    danger: 0xd9443b,
    coin: 0xe0a33a,
    steel: 0xe2d8ec,
    steelMark: 0xfdf8ff,
    hpLight: 0xffffff,
    hpDark: 0x3d2c5e,
    ball: 0x3d2c5e,
    shadow: 0x3d2c5e,
    shadowAlpha: 0.16,
    highlightAlpha: 0.35,
  }),
  aurora: mono({
    id: 'aurora',
    name: 'Aurora',
    scheme: 'dark',
    bg: 'linear-gradient(#071321 0%, #0b2a3a 50%, #12454a 80%, #2a3f6e 100%)',
    panel: 0x10253a,
    board: 0x0a1726,
    slot: 0x0e1e30,
    frame: 0x1c3a52,
    ramp: [0x173650, 0x1a5466, 0x1c7a78, 0x23a585, 0x5fd39a, 0xb4f0b8],
    fg: 0xe8fff6,
    muted: 0x86a9b4,
    piece: 0xc8f5e4,
    accent: 0xc58cff,
    onAccent: 0x1c0836,
    danger: 0xff6b81,
    coin: 0xffd45a,
    steel: 0x050c14,
    steelMark: 0x1c3a52,
    hpLight: 0xf4fffb,
    hpDark: 0x06201c,
    ball: 0xffffff,
    shadow: 0x000000,
    shadowAlpha: 0.5,
    highlightAlpha: 0.1,
  }),
  arctic: mono({
    id: 'arctic',
    name: 'Arctic',
    scheme: 'light',
    bg: 'linear-gradient(#f4f9fd, #dce9f4)',
    panel: 0xffffff,
    board: 0xf7fbfe,
    slot: 0xeaf2f9,
    frame: 0xd3e2ef,
    ramp: [0xd8e9f5, 0xb3d3ec, 0x89b8df, 0x5e97c9, 0x3d73a8, 0x24507d],
    fg: 0x1f3b57,
    muted: 0x6a8199,
    piece: 0x1f3b57,
    accent: 0xe8505b,
    onAccent: 0xffffff,
    danger: 0xd9443b,
    coin: 0xe0a33a,
    steel: 0xd5e0ea,
    steelMark: 0xf7fbfe,
    hpLight: 0xffffff,
    hpDark: 0x1f3b57,
    ball: 0x1f3b57,
    shadow: 0x1f3b57,
    shadowAlpha: 0.16,
    highlightAlpha: 0.35,
  }),
  evergreen: mono({
    id: 'evergreen',
    name: 'Evergreen',
    scheme: 'dark',
    bg: 'radial-gradient(120% 80% at 50% 0%, #1d3526, #0a140e)',
    panel: 0x182c20,
    board: 0x0f1c14,
    slot: 0x14241a,
    frame: 0x25402f,
    ramp: [0x1f3a2a, 0x25523a, 0x2e6c47, 0x3f8a55, 0x67ab6b, 0xa6d38e],
    fg: 0xeef7ea,
    muted: 0x8fab95,
    piece: 0xdcefd4,
    accent: 0xffc94d,
    onAccent: 0x2a1c02,
    danger: 0xff6b5b,
    coin: 0xffc94d,
    steel: 0x070d09,
    steelMark: 0x25402f,
    hpLight: 0xf6fff2,
    hpDark: 0x0c1f12,
    ball: 0xffffff,
    shadow: 0x000000,
    shadowAlpha: 0.5,
    highlightAlpha: 0.1,
  }),
  citrus: mono({
    id: 'citrus',
    name: 'Citrus',
    scheme: 'light',
    bg: 'linear-gradient(#fffbea, #fff0c4)',
    panel: 0xffffff,
    board: 0xfffdf3,
    slot: 0xfff6dc,
    frame: 0xf6e6b4,
    ramp: [0xfff0a8, 0xffe066, 0xffc53d, 0xff9f1c, 0xf2701e, 0xc2481b],
    fg: 0x4a3208,
    muted: 0x9a8356,
    piece: 0x4a3208,
    accent: 0x2f9e44,
    onAccent: 0xffffff,
    danger: 0xd9443b,
    coin: 0xe8a530,
    steel: 0xece2c6,
    steelMark: 0xfffdf3,
    hpLight: 0xffffff,
    hpDark: 0x4a3208,
    ball: 0x4a3208,
    shadow: 0x4a3208,
    shadowAlpha: 0.16,
    highlightAlpha: 0.35,
  }),
  // Supporter theme (GDD §11.1, §13): black and gold under a sunrise glow, holo-cyan accent.
  'supporter-gilded': mono({
    id: 'supporter-gilded',
    name: 'Gilded',
    scheme: 'dark',
    bg: 'radial-gradient(130% 60% at 50% -5%, #5a3417 0%, #2a1712 45%, #100b0e 100%)',
    panel: 0x22171a,
    board: 0x120d10,
    slot: 0x1b1418,
    frame: 0x8a6526,
    ramp: [0x3d2c22, 0x6a4620, 0x9c6a1c, 0xcf9526, 0xf5c242, 0xffe9a6],
    fg: 0xfff4dc,
    muted: 0xc9a979,
    piece: 0x9ff3ff,
    accent: 0x9ff3ff,
    onAccent: 0x06252b,
    danger: 0xff5c7a,
    coin: 0xffd66b,
    steel: 0x08060a,
    steelMark: 0x4a3420,
    hpLight: 0xfff8e6,
    hpDark: 0x1e1206,
    ball: 0xfff4dc,
    shadow: 0x000000,
    shadowAlpha: 0.55,
    highlightAlpha: 0.16,
  }),
};

export function isThemeId(x: unknown): x is ThemeId {
  return typeof x === 'string' && (THEME_IDS as readonly string[]).includes(x);
}

export function isSupporterTheme(x: unknown): x is SupporterThemeId {
  return typeof x === 'string' && (SUPPORTER_THEMES as readonly string[]).includes(x);
}

export function isShopTheme(x: unknown): x is ShopThemeId {
  return typeof x === 'string' && (SHOP_THEMES as readonly string[]).includes(x);
}

/** WCAG relative luminance of 0xRRGGBB. */
function luminance(c: number): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin((c >> 16) & 0xff) + 0.7152 * lin((c >> 8) & 0xff) + 0.0722 * lin(c & 0xff);
}

/** HP text colour for ramp step i: whichever of the theme's light or dark text reads better. */
export function hpTextColor(p: PixiTheme, i: number): number {
  return pickText(p.blockRamp[Math.max(0, Math.min(5, i))] ?? p.blockRamp[0], p.hpLight, p.hpDark);
}

function pickText(bgColor: number, lightColor: number, darkColor: number): number {
  const bg = luminance(bgColor);
  const cl = (luminance(lightColor) + 0.05) / (bg + 0.05);
  const cd = (bg + 0.05) / (luminance(darkColor) + 0.05);
  return cl >= cd ? lightColor : darkColor;
}
