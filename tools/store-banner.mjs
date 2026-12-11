// App Store product page art (Release §4.3, STO-04): the Header and Search Results assets of App
// Store Connect › Product Page › Creative assets. Key art drawn from HTML/SVG in Chromium with the
// bundled Fredoka font: the "Bounceback Core" wordmark under the glowing Core, ricochet trails that
// bank off mirrors and numbered blocks, and blocks in the colours of several themes (read from
// src/content/themes.ts). Written as 8-bit RGB PNGs (no alpha) to assets/brand/store/.
// Usage: pnpm store:banner   (PW_CHROMIUM_PATH overrides the browser binary)
// Apple crops these per device, so the wordmark, tagline and Core stay inside the central SAFE area;
// the trails and blocks around them may be cut off.
/* global document */
import { chromium } from '@playwright/test';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { THEMES } from '../src/content/themes.ts';
import { decodePng, encodeRgb } from './png-rgb.mjs';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'assets', 'brand', 'store');

/** The central share of width and height that every crop keeps. */
const SAFE = { w: 0.6, h: 0.7 };

/**
 * Each asset is laid out at w×h CSS pixels and captured at dpr, which gives the exact App Store
 * size. Positions below are fractions of the canvas; `r` and sizes are fractions of its height.
 */
const ASSETS = [
  {
    file: 'header-5244x2950.png',
    w: 2622,
    h: 1475,
    dpr: 2,
    layout: 'stacked',
    core: { x: 0.5, y: 0.355, r: 0.118 },
    title: { y: 0.705, size: 0.13 },
    trails: [
      {
        color: '#ffffff',
        pts: [
          [-0.03, 0.97],
          [0.14, 0.3],
          [0.32, 0.075],
        ],
        hit: true,
      },
      {
        color: 'synthwave',
        pts: [
          [1.03, 0.97],
          [0.865, 0.24],
          [0.69, 0.075],
        ],
        head: 0.45,
      },
      {
        color: 'aurora',
        pts: [
          [-0.03, -0.02],
          [0.2, 0.53],
        ],
        head: 0.5,
      },
      {
        color: 'ember',
        pts: [
          [1.03, 0.36],
          [0.8, 0.6],
        ],
        head: 0.4,
      },
    ],
    blocks: [
      [0.14, 0.3, 'mirror', 'midnight', 0, 0],
      [0.865, 0.24, 'mirror', 'synthwave', 0, 0],
      [0.2, 0.53, 'block', 'aurora', 4, 0, 31],
      [0.8, 0.6, 'block', 'ember', 4, 0, 18],
      [0.32, 0.075, 'block', 'midnight', 4, 0, 24],
      [0.69, 0.075, 'block', 'synthwave', 4, 0, 7],
      [0.07, 0.68, 'block', 'supporter-gilded', 4, 12, 42],
      [0.95, 0.45, 'block', 'nebula', 3, -12, 12],
      [0.05, 0.12, 'wedge', 'synthwave', 4, 0, 9],
      [0.93, 0.85, 'block', 'aurora', 3, 9, 5],
      [0.27, 0.9, 'wedge', 'supporter-gilded', 3, 0, 15],
      [0.73, 0.92, 'splitter', 'aurora', 0, -6],
      [0.95, 0.07, 'block', 'midnight', 3, 14, 3],
      [0.03, 0.43, 'splitter', 'ember', 0, 10],
    ],
    far: [
      [0.4, 0.05, 'ember', 2, 20],
      [0.6, 0.94, 'synthwave', 2, -14],
      [0.12, 0.95, 'midnight', 3, 8],
      [0.62, 0.17, 'nebula', 3, -18],
      [0.9, 0.33, 'supporter-gilded', 2, 22],
      [0.37, 0.95, 'aurora', 2, 12],
      [0.24, 0.04, 'supporter-gilded', 2, -10],
      [0.98, 0.62, 'midnight', 2, -6],
    ],
  },
  {
    file: 'search-3840x1646.png',
    w: 1920,
    h: 823,
    dpr: 2,
    layout: 'row',
    core: { x: 0.3, y: 0.5, r: 0.145 },
    title: { x: 0.415, y: 0.5, size: 0.16 },
    trails: [
      {
        color: '#ffffff',
        pts: [
          [-0.02, 1.02],
          [0.11, 0.13],
          [0.2, 0.06],
        ],
        hit: true,
      },
      {
        color: 'synthwave',
        pts: [
          [0.33, 1.04],
          [0.13, 0.8],
        ],
        head: 0.5,
      },
      {
        color: 'aurora',
        pts: [
          [1.03, 0.45],
          [0.88, 0.84],
        ],
        end: [0.66, 1.06],
        head: 0.35,
      },
      {
        color: 'ember',
        pts: [
          [0.6, -0.04],
          [0.93, 0.3],
        ],
        end: [1.04, 0.7],
        head: 0.45,
      },
    ],
    blocks: [
      [0.11, 0.13, 'mirror', 'midnight', 0, 0],
      [0.2, 0.06, 'block', 'nebula', 4, 0, 12],
      [0.13, 0.8, 'mirror', 'synthwave', 0, 0],
      [0.88, 0.84, 'block', 'aurora', 4, 0, 31],
      [0.93, 0.3, 'block', 'ember', 4, 0, 18],
      [0.04, 0.47, 'block', 'supporter-gilded', 4, 12, 42],
      [0.97, 0.66, 'wedge', 'synthwave', 4, 0, 9],
      [0.05, 0.93, 'block', 'aurora', 3, 9, 5],
      [0.77, 0.94, 'splitter', 'midnight', 0, -6],
      [0.84, 0.08, 'wedge', 'supporter-gilded', 3, 0, 15],
    ],
    far: [
      [0.5, 0.94, 'ember', 2, 20],
      [0.66, 0.06, 'synthwave', 2, -14],
      [0.2, 0.05, 'midnight', 3, 8],
      [0.97, 0.5, 'nebula', 3, -18],
      [0.33, 0.95, 'supporter-gilded', 2, 22],
      [0.73, 0.5, 'aurora', 2, 12],
    ],
  },
];

// ---- colours from the themes ---------------------------------------------------------------------

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const lum = (n) => {
  const c = [16, 8, 0].map((s) => {
    const v = ((n >> s) & 255) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
/** A theme's block colour at ramp step i and the HP ink that reads on it. */
function blockColor(theme, i) {
  const p = THEMES[theme].pixi;
  const fill = p.blockRamp[Math.min(i, p.blockRamp.length - 1)];
  const ink = lum(fill) > 0.32 ? p.hpDark : p.hpLight;
  return { fill: hex(fill), ink: hex(ink), accent: hex(p.accent) };
}
const trailColor = (c) => (c.startsWith('#') ? c : hex(THEMES[c].pixi.accent));

// ---- drawing ------------------------------------------------------------------------------------

const font = (w) =>
  readFileSync(join(ROOT, 'src/ui/fonts', `fredoka-latin-${w}-normal.woff2`)).toString('base64');

const BLOCK = 0.086; // block size, of the height
const BALL = 0.022; // ball radius, of the height

/**
 * A trail's path in pixels. It starts off-canvas, banks off the objects at its inner points and
 * ends on the Core's rim (`hit`), heads toward the Core, or runs to `end`; the ball is `head` of
 * the way along that last leg. Each object it banks off is turned so
 * the bounce is a true reflection: a mirror lies along the bisector, a block shows the face whose
 * normal is the bisector, and the ball turns at that face rather than at the block's centre.
 */
function route(a, t) {
  const cx = a.core.x * a.w;
  const cy = a.core.y * a.h;
  const R = a.core.r * a.h;
  const pts = t.pts.map(([x, y]) => [x * a.w, y * a.h]);
  const last = pts[pts.length - 1];
  const dx = cx - last[0];
  const dy = cy - last[1];
  const d = Math.hypot(dx, dy);
  pts.push(
    t.end
      ? [t.end[0] * a.w, t.end[1] * a.h]
      : t.hit
        ? [cx - (dx / d) * R * 1.02, cy - (dy / d) * R * 1.02]
        : [last[0] + dx * 0.55, last[1] + dy * 0.55],
  );
  const bounces = [];
  const unit = (p, q) => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  };
  for (let k = 1; k < pts.length - 1; k++) {
    const [fx, fy] = t.pts[k];
    const obj = a.blocks.find((b) => Math.abs(b[0] - fx) < 1e-9 && Math.abs(b[1] - fy) < 1e-9);
    if (!obj) continue;
    const din = unit(pts[k - 1], pts[k]);
    const dout = unit(pts[k], pts[k + 1]);
    const nl = Math.hypot(dout[0] - din[0], dout[1] - din[1]);
    const n = [(dout[0] - din[0]) / nl, (dout[1] - din[1]) / nl];
    const deg = (Math.atan2(n[1], n[0]) * 180) / Math.PI;
    if (obj[2] === 'mirror') {
      // The '/' mark points at -45°; the mirror line is perpendicular to the normal.
      obj[5] = deg + 90 + 45;
    } else {
      obj[5] = (((deg % 90) + 90 + 45) % 90) - 45;
      const off = (BLOCK / 2 + BALL * 0.6) * a.h;
      pts[k] = [pts[k][0] + n[0] * off, pts[k][1] + n[1] * off];
      bounces.push({ at: pts[k], n });
    }
  }
  return { pts, bounces };
}

/** Dotted ricochet trail: dots along the polyline, fading in toward the ball. */
function trail(a, t, i) {
  const { pts, bounces } = route(a, t);
  const segs = [];
  let total = 0;
  for (let k = 1; k < pts.length; k++) {
    const len = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    segs.push({ a: pts[k - 1], b: pts[k], len, at: total });
    total += len;
  }
  const tail = segs[segs.length - 1];
  const headAt = tail.at + (t.hit ? 1 : t.head) * tail.len;
  const color = trailColor(t.color);
  const step = a.h * 0.021;
  const dot = a.h * 0.0052;
  const pos = (s) => {
    const g = segs.find((q) => s <= q.at + q.len) ?? segs[segs.length - 1];
    const f = Math.min(1, (s - g.at) / g.len);
    return [g.a[0] + (g.b[0] - g.a[0]) * f, g.a[1] + (g.b[1] - g.a[1]) * f];
  };
  let out = '';
  for (let s = headAt - step * 2.2; s > 0; s -= step) {
    const k = s / headAt;
    const [x, y] = pos(s);
    out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(dot * (0.6 + 0.5 * k)).toFixed(1)}" fill="${color}" opacity="${(0.12 + 0.78 * k ** 1.6).toFixed(3)}"/>`;
  }
  // The streak behind the ball and the ball itself.
  const [hx, hy] = pos(headAt);
  const [sx, sy] = pos(Math.max(0, headAt - step * 5));
  const br = a.h * BALL;
  out += `<line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${hx.toFixed(1)}" y2="${hy.toFixed(1)}" stroke="url(#streak${i})" stroke-width="${(br * 1.7).toFixed(1)}" stroke-linecap="round"/>`;
  out += `<linearGradient id="streak${i}" gradientUnits="userSpaceOnUse" x1="${sx}" y1="${sy}" x2="${hx}" y2="${hy}"><stop offset="0" stop-color="${color}" stop-opacity="0"/><stop offset="1" stop-color="${color}" stop-opacity=".6"/></linearGradient>`;
  out += `<circle cx="${hx}" cy="${hy}" r="${br * 2.6}" fill="${color}" opacity=".18" filter="url(#blur)"/>`;
  out += `<circle cx="${hx}" cy="${hy}" r="${br}" fill="#ffffff" filter="url(#ballGlow)"/>`;
  for (const b of bounces) {
    // A flash on the face it banked off.
    const ang0 = Math.atan2(b.n[1], b.n[0]);
    for (let k = -2; k <= 2; k++) {
      const ang = ang0 + k * 0.42;
      const r0 = br * 0.5;
      const r1 = br * (1.6 + (k % 2 === 0 ? 0.6 : 0));
      out += `<line x1="${b.at[0] + Math.cos(ang) * r0}" y1="${b.at[1] + Math.sin(ang) * r0}" x2="${b.at[0] + Math.cos(ang) * r1}" y2="${b.at[1] + Math.sin(ang) * r1}" stroke="${color}" stroke-width="${br * 0.22}" stroke-linecap="round" opacity=".75"/>`;
    }
  }
  if (t.hit) {
    // Sparks where it strikes the Core.
    for (let k = 0; k < 9; k++) {
      const ang = (k / 9) * Math.PI * 2 + 0.3;
      const r0 = br * 1.6;
      const r1 = br * (2.6 + (k % 3) * 0.7);
      out += `<line x1="${hx + Math.cos(ang) * r0}" y1="${hy + Math.sin(ang) * r0}" x2="${hx + Math.cos(ang) * r1}" y2="${hy + Math.sin(ang) * r1}" stroke="#fff3d6" stroke-width="${br * 0.28}" stroke-linecap="round" opacity=".9"/>`;
    }
  }
  return out;
}

/** A board object as HTML: a numbered block, a wedge, a mirror or a splitter tile. */
function block(a, [x, y, kind, theme, step, rot, hp], far = false) {
  const s = a.h * (far ? 0.055 : BLOCK);
  const c = blockColor(theme, step);
  const p = THEMES[theme].pixi;
  const style = `left:${x * a.w - s / 2}px;top:${y * a.h - s / 2}px;width:${s}px;height:${s}px;transform:rotate(${rot}deg)`;
  if (far) {
    return `<div class="far" style="${style};background:${c.fill}"></div>`;
  }
  if (kind === 'block') {
    return `<div class="blk" style="${style};background:linear-gradient(180deg,rgba(255,255,255,.22),rgba(255,255,255,0) 42%),${c.fill};color:${c.ink};font-size:${s * 0.42}px;box-shadow:0 ${s * 0.1}px ${s * 0.22}px rgba(0,0,0,.45),0 0 ${s * 0.5}px ${c.fill}55"><span>${hp}</span></div>`;
  }
  if (kind === 'wedge') {
    return `<div class="wedge" style="${style}"><svg viewBox="0 0 100 100" width="${s}" height="${s}"><path d="M8 8 L92 92 L8 92 Z" fill="${c.fill}" stroke="${c.fill}" stroke-width="10" stroke-linejoin="round"/><text x="32" y="80" font-size="34" fill="${c.ink}" font-family="Fredoka" font-weight="700" text-anchor="middle">${hp}</text></svg></div>`;
  }
  const tile = hex(p.board);
  const glow = c.accent;
  const mark =
    kind === 'mirror'
      ? `<line x1="24" y1="76" x2="76" y2="24" stroke="${hex(p.mirror)}" stroke-width="11" stroke-linecap="round"/>`
      : `<path d="M50 80 V52 M50 52 L26 28 M50 52 L74 28" stroke="${hex(p.splitter)}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
  return `<div class="tile" style="${style};background:${tile};box-shadow:0 0 0 ${s * 0.035}px ${glow},0 0 ${s * 0.45}px ${glow}88,0 ${s * 0.1}px ${s * 0.22}px rgba(0,0,0,.5)"><svg viewBox="0 0 100 100" width="${s}" height="${s}">${mark}</svg></div>`;
}

function html(a) {
  const { w, h } = a;
  const cx = a.core.x * w;
  const cy = a.core.y * h;
  const R = a.core.r * h;
  const cells = h * 0.06;
  const title =
    a.layout === 'stacked'
      ? `<div class="title stacked" style="top:${a.title.y * h}px;font-size:${a.title.size * h}px">
           <h1>Bounceback <em>Core</em></h1><p>Place. Bounce. Break the Core.</p></div>`
      : `<div class="title row" style="left:${a.title.x * w}px;top:${a.title.y * h}px;font-size:${a.title.size * h}px">
           <h1>Bounceback<br><em>Core</em></h1><p>Place. Bounce. Break the Core.</p></div>`;
  return `<!doctype html><html><head><style>
@font-face { font-family: Fredoka; font-weight: 500; src: url(data:font/woff2;base64,${font(500)}) format('woff2'); }
@font-face { font-family: Fredoka; font-weight: 700; src: url(data:font/woff2;base64,${font(700)}) format('woff2'); }
* { margin: 0; box-sizing: border-box; }
html, body { width: ${w}px; height: ${h}px; overflow: hidden; }
body { position: relative; font-family: Fredoka, sans-serif; color: #f2f5ff;
  background:
    radial-gradient(38% 55% at 4% 100%, rgba(240,74,122,.42), rgba(240,74,122,0) 70%),
    radial-gradient(34% 50% at 100% 96%, rgba(35,165,133,.38), rgba(35,165,133,0) 70%),
    radial-gradient(30% 45% at 100% 0%, rgba(197,140,255,.30), rgba(197,140,255,0) 70%),
    radial-gradient(30% 45% at 0% 0%, rgba(80,104,166,.45), rgba(80,104,166,0) 70%),
    radial-gradient(120% 90% at 50% 20%, #1d2850, #0b0f1c 70%); }
.grid { position: absolute; inset: 0;
  background-image: linear-gradient(rgba(150,170,230,.07) 2px, transparent 2px), linear-gradient(90deg, rgba(150,170,230,.07) 2px, transparent 2px);
  background-size: ${cells}px ${cells}px; background-position: ${cx % cells}px ${cy % cells}px;
  mask-image: radial-gradient(60% 70% at ${a.core.x * 100}% ${a.core.y * 100}%, #000 10%, rgba(0,0,0,.25) 60%, transparent 100%); }
svg.fx { position: absolute; inset: 0; overflow: visible; }
.far { position: absolute; border-radius: 22%; opacity: .32; filter: blur(${h * 0.006}px); }
.blk { position: absolute; border-radius: 22%; display: grid; place-items: center; font-weight: 700; }
.wedge { position: absolute; filter: drop-shadow(0 ${h * 0.008}px ${h * 0.012}px rgba(0,0,0,.45)); }
.tile { position: absolute; border-radius: 22%; }
.tile svg, .wedge svg { display: block; }
.title { position: absolute; }
.title.stacked { left: 0; right: 0; text-align: center; transform: translateY(-50%); }
.title.row { transform: translateY(-50%); }
h1 { font-weight: 700; font-size: 1em; line-height: .98; letter-spacing: -.01em; white-space: nowrap;
  text-shadow: 0 .04em .14em rgba(0,0,0,.55); }
h1 em { font-style: normal; background: linear-gradient(180deg, #ffe3ad 0%, #ffb454 55%, #f08a2a 100%);
  -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; text-shadow: none;
  filter: drop-shadow(0 0 .12em rgba(255,180,84,.45)); }
p { margin-top: .32em; font-weight: 500; font-size: .3em; letter-spacing: .06em; color: #b9c4ea; }
.title.row p { font-size: .27em; }
</style></head><body>
<div class="grid"></div>
${a.far.map(([x, y, t, st, r]) => block(a, [x, y, 'block', t, st, r], true)).join('')}
<svg class="fx" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
<defs>
<radialGradient id="halo"><stop offset="0" stop-color="#ffb454" stop-opacity=".6"/><stop offset=".5" stop-color="#ffb454" stop-opacity=".18"/><stop offset="1" stop-color="#ffb454" stop-opacity="0"/></radialGradient>
<radialGradient id="disc" cx="40%" cy="36%" r="70%"><stop offset="0" stop-color="#ffe0a6"/><stop offset=".55" stop-color="#ffb454"/><stop offset="1" stop-color="#e8892a"/></radialGradient>
<filter id="glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${R * 0.12}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="soft" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${R * 0.05}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="ballGlow" x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="${h * 0.008}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="blur" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="${h * 0.012}"/></filter>
</defs>
<circle cx="${cx}" cy="${cy}" r="${R * 3.1}" fill="url(#halo)"/>
<circle cx="${cx}" cy="${cy}" r="${R * 2.05}" fill="none" stroke="#ffb454" stroke-opacity=".16" stroke-width="${R * 0.018}" stroke-dasharray="${R * 0.04} ${R * 0.08}"/>
<circle cx="${cx}" cy="${cy}" r="${R * 2.05}" fill="none" stroke="#ffd9a0" stroke-opacity=".5" stroke-width="${R * 0.035}" stroke-dasharray="${R * 1.2} ${R * 20}" stroke-linecap="round" transform="rotate(200 ${cx} ${cy})"/>
<circle cx="${cx}" cy="${cy}" r="${R * 1.72}" fill="none" stroke="#8fa3dc" stroke-opacity=".14" stroke-width="${R * 0.012}"/>
${a.trails.map((t, i) => trail(a, t, i)).join('')}
<circle cx="${cx}" cy="${cy}" r="${R * 1.5}" fill="none" stroke="#ffb454" stroke-width="${R * 0.25}" filter="url(#soft)"/>
<circle cx="${cx}" cy="${cy}" r="${R}" fill="url(#disc)" filter="url(#glow)"/>
<circle cx="${cx - R * 0.3}" cy="${cy - R * 0.34}" r="${R * 0.22}" fill="#fff" opacity=".35"/>
</svg>
${a.blocks.map((b) => block(a, b)).join('')}
${title}
</body></html>`;
}

/** Outline of the safe area, for previews only (`--safe DIR`). */
const safeOverlay = (a) =>
  `<div style="position:absolute;left:${((1 - SAFE.w) / 2) * a.w}px;top:${((1 - SAFE.h) / 2) * a.h}px;width:${SAFE.w * a.w}px;height:${SAFE.h * a.h}px;outline:4px dashed #0f0"></div>`;

// ---- main -------------------------------------------------------------------------------------

// `--safe DIR` writes previews with the safe area outlined into DIR instead.
const safeAt = process.argv.indexOf('--safe');
const showSafe = safeAt >= 0;
const dir = showSafe
  ? (process.argv[safeAt + 1] ?? mkdtempSync(join(tmpdir(), 'bb-store-banner-')))
  : OUT;
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
);
try {
  mkdirSync(dir, { recursive: true });
  for (const a of ASSETS) {
    const ctx = await browser.newContext({
      viewport: { width: a.w, height: a.h },
      deviceScaleFactor: a.dpr,
    });
    const page = await ctx.newPage();
    let doc = html(a);
    if (showSafe) doc = doc.replace('</body>', `${safeOverlay(a)}</body>`);
    await page.setContent(doc);
    await page.evaluate(() => document.fonts.ready);
    const png = encodeRgb(decodePng(await page.screenshot()));
    await ctx.close();
    writeFileSync(join(dir, a.file), png);
    console.log(`store:banner ${a.file} (${Math.round(png.length / 1024)} KB)`);
  }
} finally {
  await browser.close();
}
