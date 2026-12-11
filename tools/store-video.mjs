// App Store App Preview videos (Release §4, STO-05): ~25 s of real gameplay per device, H.264 High
// at 30 fps with a silent stereo AAC track, written to assets/brand/previews with a poster PNG.
// Usage: pnpm store:video [iphone|ipad] [clip…] [--keep]   (PW_CHROMIUM_PATH overrides the browser,
// BBV_BASE skips the build and records from an already served E2E bundle)
//
// Frame-exact capture: the page runs on Playwright's fake clock (rAF, timers, performance.now and
// Date) and the CDP animation timeline is frozen, so every frame advances the game, its timers and
// all CSS/Web animations by exactly 1/30 s before a screenshot. The footage is therefore perfectly
// smooth however slow the machine is, and the same on every run (fixed seeds, fixed clock).
// Placing and aiming go through the app's real pointer path (touch PointerEvents); level turns that
// happen off camera replay the committed bot solutions (tools/levelgen/solutions.json) through the
// test hooks, and the final level shot fires the solution's aim so the Core always sinks.
// Clips are joined with short crossfades and encoded by ffmpeg (FFMPEG overrides the binary).
/* global document, window, PointerEvent, HTMLElement */
import { chromium } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'assets', 'brand', 'previews');
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const FPS = 30;
/** Crossfade between clips, in frames. */
const FADE = 8;
/** The page's clock: a fixed day, so the Daily reward and dates never change between runs. */
const CLOCK_START = new Date('2026-12-11T10:00:00');
const TODAY = '2026-12-11';
const SOLUTIONS = JSON.parse(readFileSync(join(ROOT, 'tools/levelgen/solutions.json'), 'utf8'));

/**
 * App Store App Preview sizes (portrait). The viewport is the device in CSS points and the
 * scale factor brings it to the exact preview size: iPhone 6.9"/6.5" 886×1920, iPad 13" 1200×1600
 * (1032×1376 points, the iPad Pro 13" window).
 */
const DEVICES = [
  { id: 'iphone', w: 443, h: 960, dpr: 2, out: { w: 886, h: 1920 } },
  { id: 'ipad', w: 1032, h: 1376, dpr: 1200 / 1032, out: { w: 1200, h: 1600 } },
];

// ---- the seeded save ---------------------------------------------------------------------------

/** A v6 save: a player some way in, no tours, today's Daily reward claimed, sound off. */
function save(over = {}) {
  const top = over.highestUnlocked ?? 212;
  const levels = {};
  for (let i = 1; i < top; i++) {
    levels[String(i)] = { stars: i % 7 === 3 ? 2 : i % 11 === 5 ? 1 : 3, bestTurns: 3 };
  }
  const base = {
    version: 6,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    coins: 2480,
    levels,
    highestUnlocked: top,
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
        'theme.peach',
        'ball.supporter-prism',
        'theme.supporter-gilded',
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
      difficulty: 'medium',
      textSize: 'standard',
    },
    onboarding: { home: true, game: true },
    activeRun: null,
    activeMove: null,
    activeRecorded: null,
    // A Supporter (GDD §13), so the Gilded theme and Prism Opal are theirs.
    purchases: { granted: [], revoked: [], supporter: true, supporterGranted: true },
    daily: { day: 3, last: TODAY },
    freeAbilities: 0,
    gameCenter: { easy: 132, medium: 96, hard: 74, signInBonus: true },
    // Every achievement this save has earned is paid, so no coin toast pops up mid-shot.
    achievementsPaid: [
      'bb.ach.levels.1',
      'bb.ach.levels.24',
      'bb.ach.levels.100',
      'bb.ach.stars.300',
      'bb.ach.endless.50',
      'bb.ach.endless.100',
    ],
  };
  return {
    ...base,
    ...over,
    settings: { ...base.settings, ...(over.settings ?? {}) },
    cosmetics: {
      ...base.cosmetics,
      equipped: { ...base.cosmetics.equipped, ...(over.equipped ?? {}) },
    },
  };
}

const themed = (theme, over = {}) =>
  save({ ...over, settings: { theme, ...(over.settings ?? {}) } });

// ---- frame-exact capture -----------------------------------------------------------------------

const font = (w) =>
  readFileSync(join(ROOT, 'src/ui/fonts', `fredoka-latin-${w}-normal.woff2`)).toString('base64');

/**
 * Runs in the page before the app: seeds the save once per tab, and sets up the caption overlay
 * and the animation stepper (`window.__bbv`). Captions are short lines in Fredoka on a soft dark
 * pill, like the game's own callouts; they pop in and fade out.
 */
function pageSetup({ json, fonts, phone }) {
  if (!sessionStorage.getItem('bb.storeVideo')) {
    sessionStorage.setItem('bb.storeVideo', '1');
    localStorage.setItem('bb.save', json);
  }
  const seen = new WeakSet();
  let cap = null;
  const bbv = {
    /** Advance every CSS/Web animation by dt ms (the document timeline itself is frozen). */
    step(dt) {
      for (const a of document.getAnimations()) {
        if (!seen.has(a)) {
          seen.add(a);
          a.pause();
          continue;
        }
        if (a.playState === 'finished') continue;
        a.currentTime = (Number(a.currentTime) || 0) + dt;
      }
      if (cap) bbv.drawCaption(dt);
    },
    caption(html, frames, top) {
      let el = document.getElementById('bbv-cap');
      if (!el) {
        const style = document.createElement('style');
        style.textContent = `
@font-face { font-family: BBVFredoka; font-weight: 700; src: url(data:font/woff2;base64,${fonts[700]}) format('woff2'); }
#bbv-cap { position: fixed; left: 0; right: 0; z-index: 2147483647; pointer-events: none;
  display: flex; justify-content: center; font-family: BBVFredoka, Fredoka, sans-serif; }
#bbv-cap .in { text-align: center; padding: ${phone ? '9px 24px 11px' : '14px 38px 16px'};
  border-radius: 999px; color: #f3f5ff;
  background: radial-gradient(120% 140% at 50% 0%, rgba(35,45,87,.94), rgba(11,15,28,.92));
  box-shadow: 0 0 0 1.5px rgba(255,255,255,.16), 0 10px 30px rgba(0,0,0,.4), 0 0 40px rgba(255,180,84,.2); }
#bbv-cap h1 { margin: 0; font-weight: 700; font-size: ${phone ? 30 : 46}px; line-height: 1.05;
  letter-spacing: -.005em; white-space: nowrap; }
#bbv-cap h1 em { font-style: normal; background: linear-gradient(180deg, #ffd08a, #ff9a3c);
  -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }`;
        document.head.appendChild(style);
        el = document.createElement('div');
        el.id = 'bbv-cap';
        el.innerHTML = '<div class="in"><h1></h1></div>';
        document.body.appendChild(el);
      }
      el.querySelector('h1').innerHTML = html;
      el.style.top = `${top}px`;
      cap = { el, t: 0, total: (frames * 1000) / 30 };
      bbv.drawCaption(0);
    },
    drawCaption(dt) {
      cap.t += dt;
      const { t, total, el } = cap;
      const IN = 260;
      const OUT = 220;
      const k = t < IN ? t / IN : t > total - OUT ? Math.max(0, (total - t) / OUT) : 1;
      const e = 1 - (1 - k) ** 3;
      // A small overshoot on the way in, like the game's own pops.
      const s = t < IN ? 0.86 + 0.14 * e + 0.05 * Math.sin(Math.PI * k) : 1;
      el.style.opacity = String(e);
      el.style.transform = `translateY(-50%) translateY(${(1 - e) * 12}px) scale(${s})`;
      if (t >= total) {
        el.style.opacity = '0';
        cap = null;
      }
    },
  };
  window.__bbv = bbv;
}

/** AIM_TABLE[i] (src/core/aimTable.generated.ts): 8°…172° in 0.5° steps, (cos θ, −sin θ). */
function aimDir(i) {
  const a = ((8 + 0.5 * i) * Math.PI) / 180;
  return { x: Math.cos(a), y: -Math.sin(a) };
}

class Take {
  constructor(page, cdp, dir, device) {
    this.page = page;
    this.cdp = cdp;
    this.dir = dir;
    this.device = device;
    /** Frames captured so far. */
    this.frames = 0;
    /** Frames stepped (captured or not) and the clock time they reached. */
    this.ticks = 0;
    this.ms = 0;
    /** While false, frames advance the game but are not captured (off-camera turns). */
    this.rec = true;
    /** The captured frame to use as the poster, if this take has it. */
    this.poster = undefined;
  }

  /** Advance one frame of game time, then capture it while recording. */
  async frame() {
    this.ticks += 1;
    const next = Math.round((this.ticks * 1000) / FPS);
    const dt = next - this.ms;
    await this.page.clock.runFor(dt);
    await this.page.evaluate((d) => window.__bbv.step(d), dt);
    this.ms = next;
    if (!this.rec) return;
    const r = await this.cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 95,
      captureBeyondViewport: false,
      optimizeForSpeed: false,
      // CDP captures CSS pixels unless asked to scale: this renders at the device's pixels.
      clip: { x: 0, y: 0, width: this.device.w, height: this.device.h, scale: this.device.dpr },
    });
    this.frames += 1;
    writeFileSync(join(this.dir, `${String(this.frames).padStart(5, '0')}.jpg`), r.data, 'base64');
  }

  async hold(sec) {
    const n = Math.round(sec * FPS);
    for (let i = 0; i < n; i++) await this.frame();
  }

  /** Step frames until `fn(arg)` is true in the page (at most `maxSec`). */
  async until(fn, arg, maxSec = 10) {
    for (let i = 0; i < maxSec * FPS; i++) {
      if (await this.page.evaluate(fn, arg)) return;
      await this.frame();
    }
    throw new Error(`store:video: timed out waiting for ${fn.toString().slice(0, 80)} ${arg}`);
  }

  /** A caption for `sec`, centred on client y `top` (or, in a game, between the HUD and board). */
  async caption(html, sec, top = null) {
    const y = top ?? (await this.gameCaptionY());
    return this.page.evaluate(({ html, frames, y }) => window.__bbv.caption(html, frames, y), {
      html,
      frames: Math.round(sec * FPS),
      y,
    });
  }

  /**
   * Midway between the bottom of the HUD and the top of the board, or (iPad, where the board
   * sits right under the HUD) over the HUD's centred title, between Pause and the counters.
   */
  gameCaptionY() {
    return this.page.evaluate(
      (pill) => {
        const bb = window.__bb;
        const a = bb.cellCenter(0, 0);
        const b = bb.cellCenter(1, 0);
        const hud = document.querySelector('[data-testid="hud"]').getBoundingClientRect();
        const top = a.y - (b.y - a.y) * 0.62;
        return top - hud.bottom >= pill + 8 ? (hud.bottom + top) / 2 : hud.top + hud.height / 2;
      },
      this.device.id === 'iphone' ? 52 : 78,
    );
  }

  /** One touch pointer event at a client point, through the app's real input path. */
  touch(type, at, target = null) {
    return this.page.evaluate(
      ({ type, at, target }) => {
        const el =
          (target && document.querySelector(target)) ??
          window.__bbvTarget ??
          document.elementFromPoint(at.x, at.y) ??
          document.body;
        if (type === 'pointerdown') window.__bbvTarget = el;
        const ev = new PointerEvent(type, {
          pointerId: 7,
          pointerType: 'touch',
          isPrimary: true,
          clientX: at.x,
          clientY: at.y,
          bubbles: true,
          cancelable: true,
          button: 0,
          buttons: type === 'pointerdown' || type === 'pointermove' ? 1 : 0,
        });
        // Event times come from the page's (fake) clock, like the app's own timers.
        Object.defineProperty(ev, 'timeStamp', { value: performance.now() });
        el.dispatchEvent(ev);
        if (type === 'pointerup' || type === 'pointercancel') {
          window.__bbvTarget = null;
          if (type === 'pointerup' && el instanceof HTMLElement && el.closest('button'))
            el.closest('button').click();
        }
      },
      { type, at, target },
    );
  }

  /** A finger drag from `a` to `b` over `sec`, eased, one move per frame; `up` releases. */
  async drag(a, b, sec, { up = true, down = true } = {}) {
    if (down) await this.touch('pointerdown', a);
    const n = Math.max(1, Math.round(sec * FPS));
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
      await this.touch('pointermove', { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e });
      await this.frame();
    }
    if (up) await this.touch('pointerup', b);
  }

  /** A tap on an element (press, a few frames held, release: the button's press feel shows). */
  async tap(selector, holdFrames = 3) {
    await this.until((s) => document.querySelector(s) !== null, selector, 4);
    const at = await this.center(selector);
    await this.touch('pointerdown', at, selector);
    for (let i = 0; i < holdFrames; i++) await this.frame();
    await this.touch('pointerup', at, selector);
  }

  /** A tap at a client point (on the board). */
  async tapAt(at, holdFrames = 3) {
    await this.touch('pointerdown', at);
    for (let i = 0; i < holdFrames; i++) await this.frame();
    await this.touch('pointerup', at);
  }

  async center(selector) {
    const at = await this.page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, selector);
    if (!at) throw new Error(`store:video: no ${selector}`);
    return at;
  }

  cell(row, col) {
    return this.page.evaluate(([r, c]) => window.__bb.cellCenter(r, c), [row, col]);
  }

  state() {
    return this.page.evaluate(() => window.__bb.state());
  }

  /**
   * The client point `dist` world units from the launch point along `dir` (the launch point is
   * the first point of the aim guide, so it follows the balls' landing spot).
   */
  aimPoint(dir, dist) {
    return this.page.evaluate(
      ({ dir, dist }) => {
        const bb = window.__bb;
        const g = bb.state().guide;
        if (!g || !g[0]) throw new Error('no aim guide');
        const o = bb.cellCenter(0, 0);
        const k = bb.cellCenter(0, 1).x - o.x;
        const toClient = (w) => ({
          x: o.x + ((w.x - 50) * k) / 100,
          y: o.y + ((w.y - 50) * k) / 100,
        });
        return toClient({ x: g[0].x + dir.x * dist, y: g[0].y + dir.y * dist });
      },
      { dir, dist },
    );
  }

  /** Off camera: Home → Levels → level `id`, then its first `turns` solution moves played out. */
  async levelAt(id, turns) {
    const was = this.rec;
    this.rec = false;
    await this.tap('.levels-tile');
    await this.until(onScreen, 'LEVEL_MAP');
    await this.tap(`[data-testid="level-${id}"]`);
    await this.until(onScreen, 'GAME');
    await this.hold(1);
    for (const m of SOLUTIONS[String(id)].slice(0, turns)) {
      const ok = await this.page.evaluate((m) => {
        const bb = window.__bb;
        if (m.placement && !bb.place(m.placement)) return false;
        if (!bb.fireAt(m.aim)) return false;
        bb.fastForward();
        return true;
      }, m);
      if (!ok) throw new Error(`store:video: level ${id} move failed (solutions changed?)`);
      await this.until(() => window.__bb.state().phase === 'AIMING', null, 6);
      await this.hold(1.5);
    }
    this.rec = was;
  }

  /**
   * The finger sweeps the aim from `fromDeg` onto solution aim `aim` and holds; the shot is then
   * fired with that exact aim (the guide already shows it) and the gesture is let go.
   */
  async aimAndFire(aim, { fromDeg, sec = 1, holdSec = 0.35, dist = 520 }) {
    const from = await this.aimPoint(aimDir((fromDeg - 8) * 2), dist);
    const to = await this.aimPoint(aimDir(aim), dist);
    await this.drag(from, to, sec, { up: false });
    await this.hold(holdSec);
    const ok = await this.page.evaluate((i) => window.__bb.fireAt(i), aim);
    if (!ok) throw new Error('store:video: fire failed');
    await this.touch('pointercancel', to);
  }
}

/** In the page: on screen `id` with no screen transition running. */
const onScreen = (id) =>
  window.__bb?.state().screen === id &&
  document.documentElement.dataset['transitioning'] === undefined;

/** Opens the app on the fake clock with a seeded save; the returned take has captured nothing. */
async function openTake(browser, base, device, dir, data, query = '') {
  const ctx = await browser.newContext({
    viewport: { width: device.w, height: device.h },
    deviceScaleFactor: device.dpr,
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'no-preference',
  });
  await ctx.addInitScript(pageSetup, {
    json: JSON.stringify(data),
    fonts: { 700: font(700) },
    phone: device.id === 'iphone',
  });
  const page = await ctx.newPage();
  await page.clock.install({ time: CLOCK_START });
  await page.clock.pauseAt(CLOCK_START);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 });
  await page.goto(`${base}/?tour=off&intro=off${query}`);
  mkdirSync(dir, { recursive: true });
  const take = new Take(page, cdp, dir, device);
  for (let i = 0; i < 4000; i++) {
    if (await page.evaluate(() => window.__bb?.ready === true)) break;
    await page.clock.runFor(1);
  }
  await page.evaluate(() => document.fonts.ready);
  take.rec = false;
  await take.until(onScreen, 'HOME');
  take.rec = true;
  return { ctx, take };
}

// ---- the storyboard ----------------------------------------------------------------------------

/**
 * The level whose last turn sinks the Core on camera, and the turn of another whose bombs chain.
 * The aims were picked by replaying the levels' bot solutions in core and trying every aim at that
 * turn: CORE_AIM (with the solution's Mirror) sinks the Core in 2 s through three bombs, and
 * CHAIN_AIM sets off nine bombs within 3 s. Revisit them if the levels or physics change (the run
 * throws when the Core is not sunk).
 */
const CORE_LEVEL = 234;
const CORE_AIM = 266;
const CHAIN_LEVEL = 237;
const CHAIN_TURN = 4;
const CHAIN_AIM = 196;

/** Each clip records into its own take; they are joined with crossfades in this order. */
const CLIPS = [
  {
    // Home with the Core; tap the Core: Endless (Hard, seed 2). Drag the Mirror on, sweep the
    // aim onto a bank shot off it and let go: the volley ricochets, a laser fires, blocks break.
    id: 'play',
    save: () => themed('midnight', { settings: { difficulty: 'hard' } }),
    async run(t) {
      await t.page.evaluate(() => window.__bb.setSeed(2));
      t.rec = false;
      await t.hold(0.9);
      t.rec = true;
      await t.hold(1.25);
      await t.tap('.core-button');
      await t.until(onScreen, 'GAME');
      await t.hold(0.5);
      await t.caption('Place a <em>piece</em>', 2);
      await t.hold(0.2);
      await t.drag(await t.center('[data-testid="tray-active"]'), await t.cell(8, 6), 0.75);
      await t.hold(0.4);
      await t.caption('Bank the <em>shot</em>', 2.4);
      const from = await t.aimPoint(aimDir(240), 380);
      const m = await t.cell(8, 6);
      const l = await t.aimPoint({ x: 0, y: 0 }, 0);
      const to = { x: l.x + (m.x - l.x) * 0.6, y: l.y + (m.y - l.y) * 0.6 };
      await t.drag(from, to, 1.1, { up: false });
      await t.hold(0.4);
      await t.touch('pointerup', to);
      await t.hold(2.5);
    },
  },
  {
    // Synthwave: a later turn of a Bomb Field level; one shot sets off a chain of bombs.
    id: 'chain',
    save: () => themed('synthwave', { highestUnlocked: CHAIN_LEVEL }),
    async run(t) {
      await t.levelAt(CHAIN_LEVEL, CHAIN_TURN - 1);
      await t.hold(0.25);
      await t.aimAndFire(CHAIN_AIM, { fromDeg: 80, sec: 0.9 });
      await t.hold(1.7);
      // The poster: the bombs going off.
      t.poster = t.frames;
      await t.hold(1.0);
    },
  },
  {
    // Sand (light): the level map with its chapters, gliding down onto the next level, tapped.
    id: 'map',
    save: () => themed('sand', { highestUnlocked: CORE_LEVEL }),
    async run(t) {
      t.rec = false;
      await t.tap('.levels-tile');
      await t.until(onScreen, 'LEVEL_MAP');
      // Start a few rows higher (levels ahead) and glide down onto the current one.
      const lift = await t.page.evaluate(() => {
        const box = document.querySelector('.map-scroll');
        const d = Math.round(box.clientHeight * 0.55);
        box.scrollTop -= d;
        return d;
      });
      await t.hold(0.2);
      t.rec = true;
      await t.caption('<em>500</em> levels', 2.3, t.device.h * 0.2);
      const n = Math.round(1.5 * FPS);
      const top0 = await t.page.evaluate(() => document.querySelector('.map-scroll').scrollTop);
      for (let i = 1; i <= n; i++) {
        const k = i / n;
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        await t.page.evaluate(
          (y) => {
            document.querySelector('.map-scroll').scrollTop = y;
          },
          top0 + lift * e,
        );
        await t.frame();
      }
      await t.hold(0.35);
      await t.tap(`[data-testid="level-${CORE_LEVEL}"]`, 4);
      await t.hold(0.5);
    },
  },
  {
    // The level's last turn: drag the Mirror on, turn it, bank into the Core → Results, 3 stars.
    id: 'core',
    save: () => themed('sand', { highestUnlocked: CORE_LEVEL }),
    async run(t) {
      const sol = SOLUTIONS[String(CORE_LEVEL)];
      await t.levelAt(CORE_LEVEL, sol.length - 1);
      const m = sol[sol.length - 1];
      await t.hold(0.2);
      await t.caption('Break the <em>Core</em>', 2.6);
      if (m.placement) {
        const p = m.placement;
        await t.drag(
          await t.center('[data-testid="tray-active"]'),
          await t.cell(p.at.row, p.at.col),
          0.7,
        );
        await t.hold(0.3);
        const s = await t.state();
        if (p.dir && s.tentative?.dir !== p.dir) {
          await t.tapAt(await t.cell(p.at.row, p.at.col));
          await t.hold(0.3);
        }
        const now = (await t.state()).tentative;
        if (JSON.stringify(now) !== JSON.stringify(p))
          throw new Error(
            `store:video: placed ${JSON.stringify(now)}, wanted ${JSON.stringify(p)}`,
          );
      }
      await t.aimAndFire(CORE_AIM, { fromDeg: 100, sec: 0.9 });
      await t.until(onScreen, 'RESULTS', 12);
      await t.hold(1.7);
    },
  },
  {
    // Aurora Shop: pick Prism Opal, then the Gilded theme (the whole app turns gold), back Home.
    id: 'shop',
    save: () => themed('aurora'),
    async run(t) {
      t.rec = false;
      await t.tap('.shop-tile');
      await t.until(onScreen, 'SHOP');
      t.rec = true;
      await t.caption('Make it <em>yours</em>', 3, t.device.h * 0.86);
      await t.hold(0.5);
      await t.tap('button[aria-label="Equip Prism Opal"]');
      await t.hold(0.6);
      await t.tap('#tab-themes');
      await t.hold(0.5);
      await t.tap('button[aria-label="Equip Gilded"]');
      await t.hold(1.1);
      await t.tap('[data-testid="shop"] button[aria-label="Back"]');
      await t.until(onScreen, 'HOME');
      await t.hold(1.8);
    },
  },
];

// ---- encoding ----------------------------------------------------------------------------------

function ffmpeg(args) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    stdio: 'inherit',
  });
  if (r.status !== 0) throw new Error(`store:video: ffmpeg failed (${r.status})`);
}

function encode(device, clips, outFile) {
  const { w, h } = device.out;
  const args = [];
  for (const c of clips) args.push('-framerate', String(FPS), '-i', join(c.dir, '%05d.jpg'));
  args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
  const parts = clips.map(
    (_, i) =>
      `[${i}:v]scale=${w}:${h}:flags=lanczos,setsar=1,format=yuv420p,fps=${FPS},settb=1/${FPS}[c${i}]`,
  );
  let last = 'c0';
  let offset = clips[0].frames;
  for (let i = 1; i < clips.length; i++) {
    offset -= FADE;
    const out = i === clips.length - 1 ? 'v' : `x${i}`;
    parts.push(
      `[${last}][c${i}]xfade=transition=fade:duration=${FADE / FPS}:offset=${offset / FPS}[${out}]`,
    );
    last = out;
    offset += clips[i].frames;
  }
  if (clips.length === 1) parts.push('[c0]null[v]');
  const frames = offset;
  args.push(
    '-filter_complex',
    parts.join(';'),
    '-map',
    '[v]',
    '-map',
    `${clips.length}:a`,
    '-frames:v',
    String(frames),
    '-t',
    String(frames / FPS),
    '-c:v',
    'libx264',
    '-profile:v',
    'high',
    '-level:v',
    '4.0',
    '-preset',
    'slow',
    '-crf',
    '17',
    '-maxrate',
    '12M',
    '-bufsize',
    '24M',
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(FPS),
    '-g',
    String(FPS),
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-colorspace',
    'bt709',
    '-c:a',
    'aac',
    '-b:a',
    '256k',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-movflags',
    '+faststart',
    outFile,
  );
  ffmpeg(args);
  return frames;
}

// ---- main -------------------------------------------------------------------------------------

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const only = args.filter((a) => DEVICES.some((d) => d.id === a));
const onlyClips = args.filter((a) => !only.includes(a));
const work = mkdtempSync(join(tmpdir(), 'bb-store-video-'));
let base = process.env.BBV_BASE;
let server = null;
if (!base) {
  const dist = join(work, 'dist');
  await build({
    root: ROOT,
    mode: 'e2e',
    logLevel: 'error',
    build: { outDir: dist, emptyOutDir: true },
  });
  server = await preview({
    root: ROOT,
    logLevel: 'error',
    build: { outDir: dist },
    preview: { port: 4191, strictPort: false, host: '127.0.0.1' },
  });
  base = server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:4191/';
}
base = base.replace(/\/$/, '');
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
);
try {
  mkdirSync(OUT, { recursive: true });
  for (const device of DEVICES) {
    if (only.length > 0 && !only.includes(device.id)) continue;
    const clips = [];
    for (const clip of CLIPS) {
      if (onlyClips.length > 0 && !onlyClips.includes(clip.id)) continue;
      const dir = join(work, device.id, clip.id);
      const { ctx, take } = await openTake(browser, base, device, dir, clip.save(), clip.query);
      await clip.run(take);
      await ctx.close();
      clips.push({ id: clip.id, dir, frames: take.frames, poster: take.poster });
      console.log(`store:video ${device.id} ${clip.id}: ${take.frames} frames`);
    }
    if (onlyClips.length > 0) continue;
    const file = join(OUT, `${device.id}-${device.out.w}x${device.out.h}.mp4`);
    const frames = encode(device, clips, file);
    // Poster: the frame a clip marked (`take.poster`: the bomb chain), else the first frame.
    const pc = clips.find((c) => c.poster !== undefined) ?? clips[0];
    const poster = join(OUT, `${device.id}-${device.out.w}x${device.out.h}-poster.png`);
    ffmpeg([
      '-i',
      join(pc.dir, `${String(pc.poster ?? 1).padStart(5, '0')}.jpg`),
      '-vf',
      `scale=${device.out.w}:${device.out.h}:flags=lanczos,format=rgb24`,
      '-frames:v',
      '1',
      poster,
    ]);
    const mb = (statSync(file).size / 1048576).toFixed(1);
    console.log(`store:video ${file} (${(frames / FPS).toFixed(2)} s, ${mb} MB) + poster`);
  }
} finally {
  await browser.close();
  await server?.close();
  if (!process.argv.includes('--keep')) rmSync(work, { recursive: true, force: true });
  else console.log(`store:video frames kept in ${work}`);
}
