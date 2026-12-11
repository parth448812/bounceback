// Achievement and in-app purchase art (Release §4.1/§4.2): 1024×1024 PNGs drawn from HTML/SVG in
// Chromium with the bundled Fredoka font. Writes assets/brand/achievements/<id>.png (GDD §13, ten
// Game Center achievements) and assets/brand/products/<id>.png (the five products, offer-code art).
// Usage: pnpm brand:achievements   (PW_CHROMIUM_PATH overrides the browser binary)
/* global document */
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const font = readFileSync(join(ROOT, 'src/ui/fonts/fredoka-latin-700-normal.woff2')).toString(
  'base64',
);

/** Medal tiers by points: bronze, silver, gold, platinum (holo). */
const TIERS = {
  bronze: ['#ffcf9e', '#d0844a', '#7a3f18'],
  silver: ['#ffffff', '#b9c6dc', '#5d6b85'],
  gold: ['#fff2b0', '#ffc53d', '#a8650f'],
  holo: ['#9ff3ff', '#ff9ee8', '#ffd66b'],
};
const tierFor = (pts) =>
  pts >= 100 ? 'holo' : pts >= 50 ? 'gold' : pts >= 30 ? 'silver' : 'bronze';

const ACH = [
  ['bb.ach.levels.1', 10, 'core', '1'],
  ['bb.ach.levels.24', 20, 'core', '24'],
  ['bb.ach.levels.100', 30, 'core', '100'],
  ['bb.ach.levels.250', 50, 'core', '250'],
  ['bb.ach.levels.500', 100, 'core', '500'],
  ['bb.ach.stars.300', 30, 'star', '300'],
  ['bb.ach.stars.1500', 100, 'star', '1500'],
  ['bb.ach.endless.50', 20, 'ball', '50'],
  ['bb.ach.endless.100', 50, 'ball', '100'],
  ['bb.ach.hard.150', 100, 'flame', '150'],
];
const PRODUCTS = [
  ['coins.500', 'gold', 1, '500'],
  ['coins.1500', 'gold', 3, '1,500'],
  ['coins.3500', 'gold', 5, '3,500'],
  ['coins.8000', 'gold', 8, '8,000'],
  ['supporter', 'holo', 0, 'Supporter'],
];

const coin = (cx, cy, r) => `
  <g transform="translate(${cx} ${cy})">
    <circle r="${r}" fill="url(#coinG)" stroke="#a8650f" stroke-width="${r * 0.08}"/>
    <circle r="${r * 0.72}" fill="none" stroke="#fff2b0" stroke-opacity=".55" stroke-width="${r * 0.06}"/>
    <ellipse cx="${-r * 0.3}" cy="${-r * 0.35}" rx="${r * 0.28}" ry="${r * 0.16}" fill="#fffbe6" opacity=".7" transform="rotate(-30)"/>
  </g>`;

function emblem(kind) {
  switch (kind) {
    case 'core':
      return `
        <circle cx="512" cy="455" r="150" fill="#0b0f1c" stroke="#ffb454" stroke-width="16" filter="url(#glow)"/>
        <circle cx="512" cy="455" r="98" fill="none" stroke="#ffb454" stroke-width="22"/>
        <circle cx="512" cy="455" r="54" fill="url(#disc)"/>
        <circle cx="356" cy="330" r="20" fill="#fff" filter="url(#soft)"/>
        <path d="M356 330 L470 410" stroke="#fff" stroke-opacity=".5" stroke-width="8" stroke-linecap="round" stroke-dasharray="2 22"/>`;
    case 'star':
      return `
        <path transform="translate(512 455) scale(1.55)" d="M0-100 L29-40 95-31 47 15 59 81 0 50 -59 81 -47 15 -95-31 -29-40Z"
          fill="url(#starG)" stroke="#fff2b0" stroke-width="6" stroke-linejoin="round" filter="url(#glow)"/>
        <path transform="translate(372 330) scale(.38)" d="M0-100 L29-40 95-31 47 15 59 81 0 50 -59 81 -47 15 -95-31 -29-40Z" fill="#ffd66b"/>
        <path transform="translate(660 320) scale(.3)" d="M0-100 L29-40 95-31 47 15 59 81 0 50 -59 81 -47 15 -95-31 -29-40Z" fill="#ffd66b"/>`;
    case 'ball':
      return `
        <path d="M330 560 L470 330 L640 520" fill="none" stroke="#7fd4ff" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="4 30" opacity=".8"/>
        <rect x="430" y="270" width="84" height="84" rx="16" fill="#3a5bd9" transform="rotate(8 472 312)"/>
        <rect x="560" y="560" width="70" height="70" rx="14" fill="#7c4dff" transform="rotate(-10 595 595)"/>
        <circle cx="640" cy="520" r="62" fill="url(#ballG)" filter="url(#glow)"/>`;
    case 'flame':
      return `
        <path d="M512 270 C600 360 650 420 640 500 C630 590 570 640 512 640 C454 640 394 590 384 500 C376 430 420 400 452 350 C460 400 480 420 500 425 C500 370 490 320 512 270Z"
          fill="url(#flameG)" filter="url(#glow)"/>
        <path d="M512 420 C556 470 580 510 572 560 C566 600 540 620 512 620 C484 620 458 600 452 560 C448 520 476 500 490 470 C496 500 506 510 512 512Z" fill="#fff2b0" opacity=".9"/>`;
    default:
      return '';
  }
}

function productArt(count) {
  if (count === 0)
    return `
      <path transform="translate(512 440)" d="M0 120 C-140 30 -170 -60 -110 -110 C-60 -150 -10 -120 0 -80 C10 -120 60 -150 110 -110 C170 -60 140 30 0 120Z"
        fill="url(#holoG)" stroke="#fff" stroke-width="10" filter="url(#glow)"/>
      <circle cx="512" cy="430" r="28" fill="#fff" opacity=".85"/>`;
  // A pile: coins stacked in a pyramid.
  const spots = [
    [512, 470],
    [440, 500],
    [584, 500],
    [512, 400],
    [368, 530],
    [656, 530],
    [440, 430],
    [584, 430],
  ].slice(0, count);
  return spots
    .map(([x, y], i) => coin(x, y - (count > 1 ? 0 : 20), count > 1 ? 82 - i * 2 : 130))
    .reverse()
    .join('');
}

function page(inner, tier, label, small) {
  const [a, b, c] = TIERS[tier];
  return `<!doctype html><html><head><style>
    @font-face { font-family: F; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 700; }
    html, body { margin: 0; width: 1024px; height: 1024px; background: #0b0f1c; }
  </style></head><body>
  <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <defs>
      <radialGradient id="bg" cx="50%" cy="30%" r="85%"><stop offset="0" stop-color="#22305a"/><stop offset="1" stop-color="#0b0f1c"/></radialGradient>
      <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>
      <linearGradient id="ribbon" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>
      <radialGradient id="disc" cx="40%" cy="36%" r="70%"><stop offset="0" stop-color="#ffd795"/><stop offset=".55" stop-color="#ffb454"/><stop offset="1" stop-color="#e8892a"/></radialGradient>
      <radialGradient id="coinG" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#fff6c8"/><stop offset=".35" stop-color="#ffc53d"/><stop offset="1" stop-color="#d0821f"/></radialGradient>
      <radialGradient id="ballG" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#9fdcff"/></radialGradient>
      <linearGradient id="starG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2b0"/><stop offset="1" stop-color="#ffb21e"/></linearGradient>
      <linearGradient id="flameG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd66b"/><stop offset=".5" stop-color="#ff7a3d"/><stop offset="1" stop-color="#d9264f"/></linearGradient>
      <linearGradient id="holoG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9ff3ff"/><stop offset=".5" stop-color="#ff9ee8"/><stop offset="1" stop-color="#ffd66b"/></linearGradient>
      <filter id="glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="16" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <filter id="soft" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <filter id="drop"><feDropShadow dx="0" dy="12" stdDeviation="12" flood-color="#000" flood-opacity=".45"/></filter>
    </defs>
    <rect width="1024" height="1024" fill="url(#bg)"/>
    <g opacity=".08" fill="#9fb4ff">
      <rect x="60" y="80" width="90" height="90" rx="16"/><rect x="870" y="120" width="70" height="70" rx="14"/>
      <rect x="90" y="840" width="70" height="70" rx="14"/><rect x="860" y="850" width="90" height="90" rx="16"/>
    </g>
    <circle cx="512" cy="512" r="420" fill="none" stroke="url(#ring)" stroke-width="44" filter="url(#drop)"/>
    <circle cx="512" cy="512" r="380" fill="none" stroke="${a}" stroke-opacity=".35" stroke-width="6"/>
    <circle cx="512" cy="512" r="446" fill="none" stroke="${c}" stroke-opacity=".6" stroke-width="4"/>
    ${inner}
    <g filter="url(#drop)">
      <rect x="${512 - (small ? 270 : 210)}" y="650" width="${small ? 540 : 420}" height="150" rx="75" fill="url(#ribbon)"/>
      <text x="512" y="752" text-anchor="middle" font-family="F" font-weight="700" font-size="${small ? 96 : 120}" fill="#141a2e">${label}</text>
    </g>
  </svg></body></html>`;
}

const browser = await chromium.launch(
  process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
);
const p = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
const shoot = async (html, out) => {
  await p.setContent(html);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: join(ROOT, out), type: 'png' });
};
mkdirSync(join(ROOT, 'assets/brand/achievements'), { recursive: true });
mkdirSync(join(ROOT, 'assets/brand/products'), { recursive: true });
for (const [id, pts, kind, label] of ACH)
  await shoot(
    page(emblem(kind), tierFor(pts), label, label.length > 3),
    `assets/brand/achievements/${id}.png`,
  );
for (const [id, tier, count, label] of PRODUCTS)
  await shoot(
    page(productArt(count), tier, label, label.length > 3),
    `assets/brand/products/${id}.png`,
  );
await browser.close();
console.log(
  `brand:achievements wrote ${ACH.length} achievement and ${PRODUCTS.length} product images`,
);
