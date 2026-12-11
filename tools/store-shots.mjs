// App Store screenshots (Release §4, STO-02): five marketing frames per device, each a short
// Fredoka caption on a Midnight gradient over a real screen of the game, written as 8-bit RGB PNGs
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
import { deflateSync, inflateSync } from 'node:zlib';
import { build, preview } from 'vite';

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
    id: 'ipad',
    label: 'iPad 13"',
    frame: { w: 1032, h: 1376, dpr: 2 },
    screen: { w: 1032, h: 1110, dpr: 2, mobile: true },
    shown: 880,
  },
];

/** Caption, kicker line and band colours per scene (Midnight navy into the theme's amber). */
const SCENES = [
  {
    id: 'place',
    title: 'Place a piece.<br><em>Bank the shot.</em>',
    sub: 'The aim guide shows the real path',
  },
  { id: 'break', title: 'Every bounce<br><em>counts.</em>', sub: 'Chain hits and break through' },
  { id: 'map', title: '<em>500</em> levels<br>to break.', sub: '12 themed chapters, 3 stars each' },
  { id: 'shop', title: 'Make it<br><em>yours.</em>', sub: '58 balls · 34 trails · 17 themes' },
  {
    id: 'endless',
    title: 'Climb the<br><em>leaderboards.</em>',
    sub: 'Endless on Easy, Medium and Hard',
  },
];

// ---- the seeded save ---------------------------------------------------------------------------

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
        'theme.synthwave',
        'theme.aurora',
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
    purchases: { granted: [], revoked: [], supporter: false, supporterGranted: false },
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
  async place(browser, base, device) {
    const { ctx, page } = await openApp(browser, base, device, save());
    await startEndless(page, 2);
    await aimBankShot(page);
    await page.waitForTimeout(500);
    const png = await page.screenshot();
    await ctx.close();
    return png;
  },
  async break(browser, base, device) {
    const { ctx, page } = await openApp(browser, base, device, save());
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
  async map(browser, base, device) {
    const { ctx, page } = await openApp(browser, base, device, save());
    await page.getByRole('button', { name: /^Levels/ }).click();
    await settled(page);
    await page.waitForTimeout(400);
    await scrollTo(page, '[data-testid="level-212"]', 0.22);
    await page.waitForTimeout(900);
    const png = await page.screenshot();
    await ctx.close();
    return png;
  },
  async shop(browser, base, device) {
    const { ctx, page } = await openApp(browser, base, device, save());
    await page.getByRole('button', { name: /^Shop/ }).click();
    await settled(page);
    await page.waitForTimeout(400);
    // The art balls (Yin Yang, Star Blade, Black Hole...) rather than the plain colour discs.
    const card = page.getByText('Yin Yang', { exact: true });
    await card.evaluate((el) => el.closest('.shop-item')?.setAttribute('data-store-shot', ''));
    // Start the panel on a whole row of cards, measured after their staggered entrance has played.
    await page.waitForTimeout(2000);
    await scrollTo(page, '[data-store-shot]', 0.015);
    await page.waitForTimeout(600);
    const png = await page.screenshot();
    await ctx.close();
    return png;
  },
  async endless(browser, base, device) {
    const { ctx, page } = await openApp(browser, base, device, save(), '&testgc');
    await page.waitForTimeout(1200);
    const png = await page.screenshot();
    await ctx.close();
    return png;
  },
};

// ---- the marketing frame ---------------------------------------------------------------------

const font = (w) =>
  readFileSync(join(ROOT, 'src/ui/fonts', `fredoka-latin-${w}-normal.woff2`)).toString('base64');

function frameHtml(device, scene, shotB64, index) {
  const { frame, screen, shown } = device;
  const pad = device.id === 'ipad';
  const shownH = Math.round((shown * screen.h) / screen.w);
  // Alternate the glow side so the five frames read as a set when listed side by side.
  const glowX = index % 2 === 0 ? '18%' : '82%';
  return `<!doctype html><html><head><style>
@font-face { font-family: Fredoka; font-weight: 600; src: url(data:font/woff2;base64,${font(600)}) format('woff2'); }
@font-face { font-family: Fredoka; font-weight: 700; src: url(data:font/woff2;base64,${font(700)}) format('woff2'); }
@font-face { font-family: Fredoka; font-weight: 500; src: url(data:font/woff2;base64,${font(500)}) format('woff2'); }
* { margin: 0; box-sizing: border-box; }
html, body { width: ${frame.w}px; height: ${frame.h}px; overflow: hidden; }
body {
  font-family: Fredoka, sans-serif; color: #e9eeff; position: relative;
  background:
    radial-gradient(70% 38% at ${glowX} 8%, rgba(255,180,84,.42), rgba(255,180,84,0) 70%),
    radial-gradient(90% 50% at 50% 100%, rgba(88,120,255,.35), rgba(88,120,255,0) 70%),
    linear-gradient(180deg, #232d57 0%, #141a33 46%, #0b0f1c 100%);
}
.dots { position: absolute; inset: 0; opacity: .5;
  background-image: radial-gradient(rgba(233,238,255,.16) 1.2px, transparent 1.4px);
  background-size: ${pad ? 34 : 22}px ${pad ? 34 : 22}px;
  mask-image: linear-gradient(180deg, #000 0%, transparent 40%); }
.cap { position: absolute; left: 0; right: 0; top: ${pad ? 64 : 52}px; text-align: center; }
h1 { font-weight: 700; font-size: ${pad ? 76 : 46}px; line-height: 1.02; letter-spacing: -.01em;
  text-shadow: 0 ${pad ? 6 : 3}px ${pad ? 24 : 14}px rgba(0,0,0,.45); }
h1 em { font-style: normal; color: #ffb454;
  background: linear-gradient(180deg, #ffd08a, #ff9a3c); -webkit-background-clip: text; background-clip: text;
  -webkit-text-fill-color: transparent; }
p { margin-top: ${pad ? 18 : 10}px; font-weight: 500; font-size: ${pad ? 30 : 17}px; color: #aeb8e0; letter-spacing: .01em; }
.shot { position: absolute; left: 50%; top: ${pad ? 330 : 194}px;
  width: ${shown}px; height: ${shownH}px; transform: translateX(-50%);
  border-radius: ${pad ? 40 : 34}px; overflow: hidden;
  box-shadow: 0 0 0 ${pad ? 3 : 2}px rgba(255,255,255,.14), 0 ${pad ? 30 : 18}px ${pad ? 80 : 46}px rgba(0,0,0,.6),
    0 0 ${pad ? 120 : 70}px rgba(255,180,84,.16); }
.shot img { display: block; width: 100%; height: 100%; }
</style></head><body><div class="dots"></div>
<div class="cap"><h1>${scene.title}</h1><p>${scene.sub}</p></div>
<div class="shot"><img src="data:image/png;base64,${shotB64}"></div>
</body></html>`;
}

// ---- PNG: decode Chromium's RGBA screenshot, write RGB with no alpha ----------------------------

function decodePng(buf) {
  let pos = 8;
  let w = 0;
  let h = 0;
  let colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      if (data[8] !== 8 || data[12] !== 0) throw new Error('only 8-bit non-interlaced PNGs');
      colorType = data[9];
    } else if (type === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (!bpp) throw new Error(`unsupported PNG colour type ${colorType}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[dst + x - bpp] : 0;
      const b = y > 0 ? out[dst - stride + x] : 0;
      const c = x >= bpp && y > 0 ? out[dst - stride + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[dst + x] = v & 0xff;
    }
  }
  return { w, h, bpp, px: out };
}

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc = (buf) => {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, sum]);
};

/** 8-bit RGB PNG (colour type 2), alpha dropped over black; Paeth filter on every row. */
function encodeRgb({ w, h, bpp, px }) {
  const stride = w * 3;
  const rgb = Buffer.alloc(h * stride);
  for (let i = 0, j = 0; i < w * h; i++, j += bpp) {
    const a = bpp === 4 ? px[j + 3] / 255 : 1;
    rgb[i * 3] = Math.round(px[j] * a);
    rgb[i * 3 + 1] = Math.round(px[j + 1] * a);
    rgb[i * 3 + 2] = Math.round(px[j + 2] * a);
  }
  const raw = Buffer.alloc(h * (stride + 1));
  for (let y = 0; y < h; y++) {
    const row = y * (stride + 1);
    raw[row] = 4;
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      const a = x >= 3 ? rgb[i - 3] : 0;
      const b = y > 0 ? rgb[i - stride] : 0;
      const c = x >= 3 && y > 0 ? rgb[i - stride - 3] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      raw[row + 1 + x] = (rgb[i] - pred) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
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
  preview: { port: 4190, strictPort: false, host: '127.0.0.1' },
});
const base = (server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:4190/').replace(/\/$/, '');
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
      const shot = await CAPTURE[scene.id](browser, base, device);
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
