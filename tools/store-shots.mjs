// App Store screenshots (Release §4, STO-02): five marketing frames per device, each a real screen of
// the game in a different theme under a short Fredoka caption on a backdrop tinted to match that
// theme (SCENES below), written as 8-bit RGB PNGs
// (no alpha) to fastlane/screenshots/en-US for `fastlane ios store`.
// Usage: pnpm store:shots   (PW_CHROMIUM_PATH overrides the browser binary)
// Builds the E2E bundle (test hooks, `?testgc`) into a temp folder, serves it with `vite preview` on a
// free port, seeds a save per scene, and stops the server when done. Fixed seeds and placements keep
// the boards the same from run to run; `pnpm store:shots place shop` redoes only those scenes.
/* global document, window, PointerEvent, HTMLElement, getComputedStyle */
import { chromium } from '@playwright/test';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { decodePng, encodeRgb } from './png-rgb.mjs';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'fastlane', 'screenshots', 'en-US');

/**
 * Final frame size in CSS points × dpr = the App Store size. `screen` is the viewport the game is
 * captured at; it is drawn `shown` points wide inside the frame.
 */
const DEVICES = [
  {
    id: 'iphone',
    label: 'iPhone 6.9"',
    frame: { w: 440, h: 956, dpr: 3 },
    screen: { w: 440, h: 850, dpr: 3, mobile: true },
    shown: 380,
  },
  {
    id: 'iphone63',
    label: 'iPhone 6.3"',
    frame: { w: 402, h: 874, dpr: 3 },
    screen: { w: 402, h: 777, dpr: 3, mobile: true },
    shown: 347,
  },
  {
    id: 'ipad',
    label: 'iPad 13"',
    frame: { w: 1032, h: 1376, dpr: 2 },
    screen: { w: 1032, h: 1110, dpr: 2, mobile: true },
    shown: 880,
  },
];

/**
 * Each scene shows the game in a different theme (GDD §11.1), and its caption band is tinted to
 * match: `bg` top-to-bottom stops, the `em` gradient for the highlighted words, two glows, and the
 * title and kicker inks. Colours come from the theme definitions in src/content/themes.ts.
 */
const SCENES = [
  {
    id: 'place',
    theme: 'midnight',
    title: 'Place a piece.<br><em>Bank the shot.</em>',
    sub: 'The aim guide shows the real path',
    look: {
      light: false,
      bg: ['#26315f', '#141a33', '#0b0f1c'],
      em: ['#ffd08a', '#ff9a3c'],
      glow: '255,180,84',
      glow2: '88,120,255',
      fg: '#e9eeff',
      sub: '#aeb8e0',
    },
  },
  {
    id: 'break',
    theme: 'synthwave',
    title: 'Every bounce<br><em>counts.</em>',
    sub: 'Chain hits and break through',
    look: {
      light: false,
      bg: ['#3d0f63', '#22093d', '#13051f'],
      em: ['#b8fbff', '#5ef2ff'],
      glow: '240,74,122',
      glow2: '94,242,255',
      fg: '#fbeaff',
      sub: '#d9a8e6',
    },
  },
  {
    id: 'map',
    theme: 'aurora',
    title: '<em>500</em> levels<br>to break.',
    sub: '12 themed chapters, 3 stars each',
    look: {
      light: false,
      bg: ['#0f3b4a', '#0a2234', '#06111d'],
      em: ['#d2f8c8', '#5fd39a'],
      glow: '95,211,154',
      glow2: '197,140,255',
      fg: '#e8fff6',
      sub: '#9cc4c6',
    },
  },
  {
    id: 'shop',
    theme: 'supporter-gilded',
    title: 'Make it<br><em>yours.</em>',
    sub: '17 themes, 58 balls and 34 trails',
    look: {
      light: false,
      bg: ['#4a2a14', '#24140f', '#100b0e'],
      em: ['#fff3c4', '#f5c242'],
      glow: '214,150,60',
      glow2: '159,243,255',
      fg: '#fff4dc',
      sub: '#d6b98a',
    },
  },
  {
    id: 'endless',
    theme: 'sand',
    title: 'Climb the<br><em>leaderboards.</em>',
    sub: 'Endless on Easy, Medium and Hard',
    look: {
      light: true,
      bg: ['#fdf7ee', '#f4e7d5', '#e8d3b8'],
      em: ['#2aa5a0', '#1f7f80'],
      glow: '211,155,111',
      glow2: '31,138,138',
      fg: '#5a3420',
      sub: '#8f6a4f',
    },
  },
];

// ---- the seeded save ---------------------------------------------------------------------------

/** SHOP_THEMES in src/content/themes.ts: the player owns them all, so any can be shown. */
const SHOP_THEMES = [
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

const today = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** A v6 save for the scenes: a player some way in, no tours, today's daily reward claimed. */
function save(over = {}) {
  const levels = {};
  for (let i = 1; i <= 211; i++) {
    levels[String(i)] = { stars: i % 7 === 3 ? 2 : i % 11 === 5 ? 1 : 3, bestTurns: 3 };
  }
  const base = {
    version: 6,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    coins: 2480,
    levels,
    highestUnlocked: 212,
    endless: { best: 132, runs: 41, bestMedium: 96, runsMedium: 18, bestHard: 74, runsHard: 9 },
    abilitiesUnlocked: ['powerShot', 'shockwave', 'pierce'],
    cosmetics: {
      owned: [
        'ball.classic',
        'trail.none',
        'ball.starblade',
        'ball.yinyang',
        'ball.galaxy',
        'ball.blackhole',
        'ball.fireball',
        'ball.tennis',
        'ball.cherry',
        'ball.sky',
        'trail.neon',
        'trail.stardust',
        'trail.comet',
        ...SHOP_THEMES.map((t) => `theme.${t}`),
      ],
      equipped: { ball: 'ball.fireball', trail: 'trail.stardust' },
    },
    settings: {
      sound: false,
      music: false,
      sfxVolume: 8,
      musicVolume: 6,
      menuTrack: 'orbit',
      haptics: true,
      aimGuide: 'long',
      reducedMotion: false,
      theme: 'midnight',
      leftHanded: false,
      lastAbility: 'powerShot',
      difficulty: 'hard',
      textSize: 'standard',
    },
    onboarding: { home: true, game: true },
    activeRun: null,
    activeMove: null,
    activeRecorded: null,
    // A Supporter (GDD §13), so the Gilded theme and Prism Opal are theirs.
    purchases: { granted: [], revoked: [], supporter: true, supporterGranted: true },
    daily: { day: 3, last: today() },
    freeAbilities: 0,
    gameCenter: { easy: 132, medium: 96, hard: 74, signInBonus: true },
    achievementsPaid: [
      'bb.ach.levels.1',
      'bb.ach.levels.24',
      'bb.ach.levels.100',
      'bb.ach.stars.300',
      'bb.ach.endless.50',
      'bb.ach.endless.100',
    ],
  };
  return { ...base, ...over, settings: { ...base.settings, ...(over.settings ?? {}) } };
}

/** The save for a scene: its theme, and in the Shop the Supporter ball equipped. */
const themed = (scene) =>
  save({
    settings: { theme: scene.theme },
    ...(scene.id === 'shop'
      ? {
          cosmetics: {
            ...save().cosmetics,
            equipped: { ball: 'ball.supporter-prism', trail: 'trail.stardust' },
          },
        }
      : {}),
  });

// ---- capturing the game -------------------------------------------------------------------------

const ready = (page) => page.waitForFunction(() => window.__bb?.ready === true);
const settled = (page) =>
  page.waitForFunction(() => document.documentElement.dataset['transitioning'] === undefined);

async function openApp(browser, base, device, data, query = '') {
  const s = device.screen;
  const ctx = await browser.newContext({
    viewport: { width: s.w, height: s.h },
    deviceScaleFactor: s.dpr,
    isMobile: s.mobile,
    hasTouch: true,
  });
  await ctx.addInitScript((json) => {
    if (sessionStorage.getItem('bb.storeShots')) return;
    sessionStorage.setItem('bb.storeShots', '1');
    localStorage.setItem('bb.save', json);
  }, JSON.stringify(data));
  const page = await ctx.newPage();
  await page.goto(`${base}/?tour=off&intro=off${query}`);
  await ready(page);
  await settled(page);
  await page.waitForTimeout(600);
  return { ctx, page };
}

async function startEndless(page, seed) {
  await page.evaluate((s) => window.__bb?.setSeed(s), seed);
  await page.getByRole('button', { name: 'Endless', exact: true }).click();
  await page.getByTestId('game').waitFor();
  await settled(page);
  // Past the fire guard (RULE-AIM-08) so the aim drag below counts.
  await page.waitForTimeout(800);
}

/** Hard Endless, seed 2: a Mirror at row 8 column 6 and the finger held on a bank shot through it. */
async function aimBankShot(page) {
  const ok = await page.evaluate(() =>
    window.__bb?.place({ type: 'mirror', at: { row: 8, col: 6 }, dir: '/' }),
  );
  if (!ok) throw new Error('store:shots: the Mirror could not be placed (seed or rules changed?)');
  // The finger goes 60% of the way from the launch point to the Mirror, so it lands on an empty
  // cell (touching the Mirror would pick it up instead of aiming).
  const at = await page.evaluate(() => {
    const bb = window.__bb;
    if (!bb) throw new Error('no test hooks');
    const a = bb.cellCenter(11, 4);
    const b = bb.cellCenter(10, 4);
    const launch = { x: a.x, y: a.y + (a.y - b.y) / 2 };
    const m = bb.cellCenter(8, 6);
    return { x: launch.x + (m.x - launch.x) * 0.6, y: launch.y + (m.y - launch.y) * 0.6 };
  });
  await touch(page, at, ['pointerdown', 'pointermove']);
  await page.waitForFunction(() => window.__bb?.state().guide !== null);
  return at;
}

/** Fires touch pointer events at one point, through the app's real input path. */
function touch(page, at, types) {
  return page.evaluate(
    ({ at, types }) => {
      const el = document.elementFromPoint(at.x, at.y) ?? document.body;
      for (const [i, type] of types.entries()) {
        el.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 7,
            pointerType: 'touch',
            isPrimary: true,
            clientX: at.x,
            clientY: at.y + (type === 'pointerdown' ? 3 : i === types.length - 1 ? 0 : 1),
            bubbles: true,
            cancelable: true,
            button: 0,
            buttons: type === 'pointerup' ? 0 : 1,
          }),
        );
      }
    },
    { at, types },
  );
}

/** Scrolls the nearest scrolling ancestor so `selector` sits `frac` of the way down it. */
function scrollTo(page, selector, frac) {
  return page.evaluate(
    ({ selector, frac }) => {
      const el = document.querySelector(selector);
      if (!(el instanceof HTMLElement)) throw new Error(`no ${selector}`);
      let box = el.parentElement;
      while (
        box &&
        !(
          box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY)
        )
      )
        box = box.parentElement;
      if (!box) return;
      const r = el.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      // The iPad layout scales the UI, so screen pixels and scroll pixels differ.
      const k = box.clientHeight / b.height;
      box.scrollTop += (r.top - b.top) * k - box.clientHeight * frac;
    },
    { selector, frac },
  );
}

/** Each scene returns a PNG of the game screen at the device's `screen` viewport. */
const CAPTURE = {
  async place(browser, base, device, scene) {
    const { ctx, page } = await openApp(browser, base, device, themed(scene));
    await startEndless(page, 2);
    await aimBankShot(page);
    await page.waitForTimeout(500);
    const png = await page.screenshot();
    await ctx.close();
    return png;
  },
  async break(browser, base, device, scene) {
    const { ctx, page } = await openApp(browser, base, device, themed(scene));
    await startEndless(page, 2);
    const at = await aimBankShot(page);
    await page.waitForTimeout(300);
    await touch(page, at, ['pointerup']);
    // Mid-volley: balls in flight, a laser firing, blocks breaking.
    await page.waitForTimeout(2000);
    const png = await page.screenshot();
    await ctx.close();
    return png;
  },
  async map(browser, base, device, scene) {
    const { ctx, page } = await openApp(browser, base, device, themed(scene));
    await page.getByRole('button', { name: /^Levels/ }).click();
    await settled(page);
    await page.waitForTimeout(400);
    await scrollTo(page, '[data-testid="level-212"]', 0.22);
    await page.waitForTimeout(900);
    const png = await page.screenshot();
    await ctx.close();
    return png;
  },
  async shop(browser, base, device, scene) {
    const { ctx, page } = await openApp(browser, base, device, themed(scene));
    await page.getByRole('button', { name: /^Shop/ }).click();
    await settled(page);
    await page.waitForTimeout(400);
    // The first row: Classic, then Prism Opal (the Supporter ball, equipped) and the art balls.
    await page.getByTestId('supporter-item').waitFor();
    await page.waitForTimeout(2000);
    const png = await page.screenshot();
    await ctx.close();
    return png;
  },
  async endless(browser, base, device, scene) {
    const { ctx, page } = await openApp(browser, base, device, themed(scene), '&testgc');
    await page.waitForTimeout(1200);
    const png = await page.screenshot();
    await ctx.close();
    return png;
  },
};

// ---- the marketing frame ---------------------------------------------------------------------

const font = (w) =>
  readFileSync(join(ROOT, 'src/ui/fonts', `fredoka-latin-${w}-normal.woff2`)).toString('base64');

/** '#rrggbb' → 'r,g,b' for rgba(). */
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(',');

function frameHtml(device, scene, shotB64, index) {
  const { frame, screen, shown } = device;
  const { look } = scene;
  const pad = device.id === 'ipad';
  const shownH = Math.round((shown * screen.h) / screen.w);
  const top = pad ? 330 : 194;
  // Alternate the glow side so the five frames read as a set when listed side by side.
  const glowX = index % 2 === 0 ? '16%' : '84%';
  const ink = look.light ? '90,52,32' : '0,0,0';
  return `<!doctype html><html><head><style>
@font-face { font-family: Fredoka; font-weight: 600; src: url(data:font/woff2;base64,${font(600)}) format('woff2'); }
@font-face { font-family: Fredoka; font-weight: 700; src: url(data:font/woff2;base64,${font(700)}) format('woff2'); }
@font-face { font-family: Fredoka; font-weight: 500; src: url(data:font/woff2;base64,${font(500)}) format('woff2'); }
* { margin: 0; box-sizing: border-box; }
html, body { width: ${frame.w}px; height: ${frame.h}px; overflow: hidden; }
body {
  font-family: Fredoka, sans-serif; color: ${look.fg}; position: relative;
  background:
    radial-gradient(75% 36% at ${glowX} 6%, rgba(${look.glow},${look.light ? 0.38 : 0.55}), rgba(${look.glow},0) 70%),
    radial-gradient(60% 30% at ${index % 2 === 0 ? '96%' : '4%'} 22%, rgba(${look.glow2},${look.light ? 0.2 : 0.28}), rgba(${look.glow2},0) 70%),
    radial-gradient(95% 45% at 50% 104%, rgba(${look.glow2},${look.light ? 0.25 : 0.4}), rgba(${look.glow2},0) 70%),
    linear-gradient(180deg, ${look.bg[0]} 0%, ${look.bg[1]} 46%, ${look.bg[2]} 100%);
}
.dots { position: absolute; inset: 0; opacity: .55;
  background-image: radial-gradient(${look.light ? 'rgba(90,52,32,.16)' : 'rgba(255,255,255,.16)'} 1.2px, transparent 1.4px);
  background-size: ${pad ? 34 : 22}px ${pad ? 34 : 22}px;
  mask-image: linear-gradient(180deg, #000 0%, transparent 40%); }
.cap { position: absolute; left: 0; right: 0; top: ${pad ? 64 : 52}px; text-align: center; }
h1 { font-weight: 700; font-size: ${pad ? 78 : 47}px; line-height: 1.02; letter-spacing: -.01em;
  text-shadow: 0 ${pad ? 6 : 3}px ${pad ? 24 : 14}px rgba(${ink},${look.light ? 0.14 : 0.45}); }
h1 em { font-style: normal; color: ${look.em[1]};
  background: linear-gradient(180deg, ${look.em[0]}, ${look.em[1]}); -webkit-background-clip: text; background-clip: text;
  -webkit-text-fill-color: transparent;
  ${look.light ? '' : `filter: drop-shadow(0 0 ${pad ? 22 : 14}px rgba(${rgb(look.em[1])},.35));`} }
p { margin-top: ${pad ? 18 : 10}px; font-weight: 500; font-size: ${pad ? 30 : 17}px; color: ${look.sub}; letter-spacing: .01em; }
.halo { position: absolute; left: 50%; top: ${top + shownH / 2}px; width: ${shown * 1.5}px; height: ${shownH * 1.05}px;
  transform: translate(-50%, -50%); border-radius: 50%;
  background: radial-gradient(closest-side, rgba(${look.glow},${look.light ? 0.3 : 0.32}), rgba(${look.glow},0)); }
.shot { position: absolute; left: 50%; top: ${top}px;
  width: ${shown}px; height: ${shownH}px; transform: translateX(-50%);
  border-radius: ${pad ? 40 : 34}px; overflow: hidden;
  box-shadow: 0 0 0 ${pad ? 3 : 2}px ${look.light ? 'rgba(90,52,32,.14)' : 'rgba(255,255,255,.16)'},
    0 ${pad ? 30 : 18}px ${pad ? 80 : 46}px rgba(${ink},${look.light ? 0.28 : 0.6}),
    0 0 ${pad ? 120 : 70}px rgba(${look.glow},${look.light ? 0.2 : 0.22}); }
.shot img { display: block; width: 100%; height: 100%; }
</style></head><body><div class="dots"></div>
<div class="cap"><h1>${scene.title}</h1><p>${scene.sub}</p></div>
<div class="halo"></div>
<div class="shot"><img src="data:image/png;base64,${shotB64}"></div>
</body></html>`;
}

// ---- main -------------------------------------------------------------------------------------

const only = process.argv.slice(2);
const dist = mkdtempSync(join(tmpdir(), 'bb-store-shots-'));
await build({
  root: ROOT,
  mode: 'e2e',
  logLevel: 'error',
  build: { outDir: dist, emptyOutDir: true },
});
const server = await preview({
  root: ROOT,
  logLevel: 'error',
  build: { outDir: dist },
  preview: { port: 4183, strictPort: false, host: '127.0.0.1' },
});
const base = (server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:4183/').replace(/\/$/, '');
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
);
try {
  mkdirSync(OUT, { recursive: true });
  if (only.length === 0) {
    for (const f of readdirSync(OUT)) if (f.endsWith('.png')) rmSync(join(OUT, f));
  }
  for (const device of DEVICES) {
    for (const [i, scene] of SCENES.entries()) {
      if (only.length > 0 && !only.includes(scene.id)) continue;
      const shot = await CAPTURE[scene.id](browser, base, device, scene);
      const ctx = await browser.newContext({
        viewport: { width: device.frame.w, height: device.frame.h },
        deviceScaleFactor: device.frame.dpr,
      });
      const page = await ctx.newPage();
      await page.setContent(frameHtml(device, scene, shot.toString('base64'), i));
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => [...document.images].every((im) => im.complete));
      const png = encodeRgb(decodePng(await page.screenshot()));
      await ctx.close();
      const name = `${i + 1}_${device.id}_${scene.id}.png`;
      writeFileSync(join(OUT, name), png);
      console.log(`store:shots ${device.label} ${name} (${Math.round(png.length / 1024)} KB)`);
    }
  }
} finally {
  await browser.close();
  await server.close();
  rmSync(dist, { recursive: true, force: true });
}
