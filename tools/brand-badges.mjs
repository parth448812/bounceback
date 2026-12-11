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
  ['coins.500', 'bronze', 'pouch', '500'],
  ['coins.1500', 'silver', 'bag', '1,500'],
  ['coins.3500', 'gold', 'chest', '3,500'],
  ['coins.8000', 'holo', 'vault', '8,000'],
  ['supporter', 'holo', 'heart', 'Supporter'],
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

/** A coin seen edge-on in a stack (ellipse top + rim). */
const stack = (x, base, n, r) =>
  Array.from({ length: n }, (_, i) => {
    const y = base - i * r * 0.32;
    return `<ellipse cx="${x}" cy="${y + r * 0.16}" rx="${r}" ry="${r * 0.36}" fill="#b8741c"/>
      <ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.36}" fill="url(#coinG)" stroke="#a8650f" stroke-width="3"/>`;
  }).join('');

const spill = (spots) =>
  spots
    .map(([x, y, r, rot = 0]) => `<g transform="rotate(${rot} ${x} ${y})">${coin(x, y, r)}</g>`)
    .join('');

const sparkle = (x, y, s) =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0-40 C4-8 8-4 40 0 C8 4 4 8 0 40 C-4 8-8 4-40 0 C-8-4-4-8 0-40Z" fill="#fff8d6"/>`;

/** Pack art named after the pack: a pouch, a bag, a chest and a vault, each spilling coins. */
function productArt(kind) {
  switch (kind) {
    case 'pouch':
      return `
        <ellipse cx="512" cy="618" rx="190" ry="26" fill="#000" opacity=".35"/>
        <path d="M454 352 C420 392 372 438 372 512 C372 590 438 626 512 626 C586 626 652 590 652 512 C652 438 604 392 570 352Z"
          fill="url(#leatherG)" stroke="#5a2c10" stroke-width="8"/>
        <path d="M420 470 C440 430 470 400 490 380" stroke="#ffd9a8" stroke-opacity=".45" stroke-width="16" stroke-linecap="round" fill="none"/>
        <path d="M444 352 L458 290 L490 318 L512 282 L534 318 L566 290 L580 352Z" fill="#d18a4a" stroke="#5a2c10" stroke-width="8" stroke-linejoin="round"/>
        <rect x="440" y="340" width="144" height="26" rx="13" fill="#6b3414"/>
        <path d="M570 354 C620 360 640 400 616 420 C600 432 590 412 604 398" fill="none" stroke="#6b3414" stroke-width="10" stroke-linecap="round"/>
        <circle cx="512" cy="500" r="46" fill="none" stroke="#ffc53d" stroke-width="10" opacity=".8"/>
        ${spill([
          [632, 596, 54, -18],
          [700, 560, 44, 22],
          [360, 604, 40, 10],
        ])}
        ${sparkle(660, 300, 0.9)}`;
    case 'bag':
      return `
        <ellipse cx="512" cy="622" rx="250" ry="30" fill="#000" opacity=".35"/>
        <path d="M450 330 C390 380 320 450 320 532 C320 610 400 636 512 636 C624 636 704 610 704 532 C704 450 634 380 574 330Z"
          fill="url(#sackG)" stroke="#7a5520" stroke-width="8"/>
        <path d="M380 520 C384 450 420 410 456 380" stroke="#fff3d0" stroke-opacity=".5" stroke-width="18" stroke-linecap="round" fill="none"/>
        <path d="M450 330 C430 300 420 270 440 250 C470 262 490 290 512 290 C534 290 554 262 584 250 C604 270 594 300 574 330Z"
          fill="#f0d79c" stroke="#7a5520" stroke-width="8" stroke-linejoin="round"/>
        ${spill([
          [480, 268, 30, -10],
          [540, 262, 32, 12],
          [512, 250, 28, 0],
        ])}
        <path d="M440 334 C480 350 544 350 584 334" stroke="#8a4a1c" stroke-width="18" stroke-linecap="round" fill="none"/>
        <path d="M584 336 C630 350 640 390 610 400" stroke="#8a4a1c" stroke-width="10" stroke-linecap="round" fill="none"/>
        <circle cx="512" cy="512" r="72" fill="url(#coinG)" stroke="#a8650f" stroke-width="8"/>
        <circle cx="512" cy="512" r="50" fill="none" stroke="#fff2b0" stroke-opacity=".6" stroke-width="6"/>
        <text x="512" y="545" text-anchor="middle" font-family="F" font-weight="700" font-size="92" fill="#a8650f">B</text>
        ${spill([
          [300, 600, 48, -15],
          [360, 618, 42, 12],
          [690, 604, 50, 18],
          [740, 570, 38, -8],
          [640, 630, 36, 0],
        ])}
        ${sparkle(330, 330, 0.8)}${sparkle(712, 300, 1)}`;
    case 'chest':
      return `
        <circle cx="512" cy="420" r="210" fill="url(#shineG)"/>
        <ellipse cx="512" cy="626" rx="260" ry="28" fill="#000" opacity=".35"/>
        <path d="M352 440 L380 300 C390 260 634 260 644 300 L672 440Z" fill="#4a230d" stroke="#2c1406" stroke-width="8" stroke-linejoin="round"/>
        <path d="M380 300 C390 260 634 260 644 300" fill="none" stroke="#ffc53d" stroke-width="16"/>
        <path d="M372 440 C380 390 430 372 512 372 C594 372 644 390 652 440Z" fill="#ffc53d"/>
        ${spill([
          [430, 420, 40, -12],
          [498, 396, 44, 6],
          [570, 408, 42, -6],
          [622, 430, 34, 14],
          [466, 380, 32, 0],
          [540, 372, 30, 10],
        ])}
        <rect x="342" y="440" width="340" height="186" rx="18" fill="url(#woodG)" stroke="#2c1406" stroke-width="8"/>
        <rect x="342" y="440" width="340" height="34" rx="12" fill="url(#bandG)" stroke="#7a4a10" stroke-width="5"/>
        <rect x="380" y="440" width="34" height="186" fill="url(#bandG)" stroke="#7a4a10" stroke-width="5"/>
        <rect x="610" y="440" width="34" height="186" fill="url(#bandG)" stroke="#7a4a10" stroke-width="5"/>
        <rect x="476" y="474" width="72" height="84" rx="12" fill="url(#bandG)" stroke="#7a4a10" stroke-width="6"/>
        <path d="M512 500 a14 14 0 1 1 0.1 0 M506 512 L500 538 L524 538 L518 512Z" fill="#4a230d"/>
        ${spill([
          [300, 606, 46, -20],
          [726, 600, 48, 16],
          [672, 640, 36, 0],
        ])}
        ${sparkle(330, 300, 1)}${sparkle(700, 330, 0.8)}${sparkle(512, 250, 0.7)}`;
    case 'vault':
      return `
        <circle cx="486" cy="452" r="230" fill="url(#shineG)"/>
        <ellipse cx="512" cy="632" rx="270" ry="26" fill="#000" opacity=".35"/>
        <rect x="318" y="272" width="388" height="358" rx="36" fill="url(#steelG)" stroke="#2b3550" stroke-width="10"/>
        <rect x="338" y="292" width="348" height="318" rx="26" fill="none" stroke="#e6edf8" stroke-opacity=".35" stroke-width="4"/>
        <circle cx="490" cy="452" r="138" fill="#141a2e" stroke="#5d6b85" stroke-width="16"/>
        <circle cx="490" cy="452" r="122" fill="url(#vaultIn)"/>
        ${stack(430, 520, 6, 38)}${stack(540, 524, 8, 38)}${stack(488, 552, 4, 38)}
        <path d="M630 324 C690 336 720 390 720 452 C720 514 690 568 630 580 L620 562 C664 548 690 504 690 452 C690 400 664 356 620 342Z"
          fill="url(#steelG)" stroke="#2b3550" stroke-width="8"/>
        <ellipse cx="704" cy="452" rx="34" ry="120" fill="url(#steelG)" stroke="#2b3550" stroke-width="8"/>
        <g stroke="#2b3550" stroke-width="8" stroke-linecap="round"><path d="M704 392 L704 512"/><path d="M684 452 L724 452"/></g>
        <circle cx="704" cy="452" r="14" fill="#e6edf8" stroke="#2b3550" stroke-width="6"/>
        ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<circle cx="${490 + Math.cos((i * Math.PI) / 4) * 158}" cy="${452 + Math.sin((i * Math.PI) / 4) * 158}" r="9" fill="#e6edf8" stroke="#2b3550" stroke-width="4"/>`).join('')}
        ${spill([
          [312, 610, 48, -14],
          [372, 630, 40, 10],
          [690, 616, 46, 18],
          [748, 588, 36, -6],
        ])}
        ${sparkle(350, 300, 0.9)}${sparkle(470, 400, 0.6)}${sparkle(560, 470, 0.5)}`;
    default:
      return `
      <path transform="translate(512 440)" d="M0 120 C-140 30 -170 -60 -110 -110 C-60 -150 -10 -120 0 -80 C10 -120 60 -150 110 -110 C170 -60 140 30 0 120Z"
        fill="url(#holoG)" stroke="#fff" stroke-width="10" filter="url(#glow)"/>
      <circle cx="512" cy="430" r="28" fill="#fff" opacity=".85"/>`;
  }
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
      <linearGradient id="leatherG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e09a55"/><stop offset=".6" stop-color="#b0612a"/><stop offset="1" stop-color="#7a3f18"/></linearGradient>
      <linearGradient id="sackG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6e2b0"/><stop offset=".6" stop-color="#d8b06a"/><stop offset="1" stop-color="#a87a3a"/></linearGradient>
      <linearGradient id="woodG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a5582a"/><stop offset="1" stop-color="#5e2c10"/></linearGradient>
      <linearGradient id="bandG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2b0"/><stop offset=".5" stop-color="#ffc53d"/><stop offset="1" stop-color="#c47e18"/></linearGradient>
      <linearGradient id="steelG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e6edf8"/><stop offset=".5" stop-color="#9aa8c2"/><stop offset="1" stop-color="#4f5d7a"/></linearGradient>
      <radialGradient id="vaultIn" cx="50%" cy="70%" r="70%"><stop offset="0" stop-color="#6b4a12"/><stop offset="1" stop-color="#141a2e"/></radialGradient>
      <radialGradient id="shineG"><stop offset="0" stop-color="#ffd66b" stop-opacity=".55"/><stop offset="1" stop-color="#ffd66b" stop-opacity="0"/></radialGradient>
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
for (const [id, tier, kind, label] of PRODUCTS)
  await shoot(
    page(productArt(kind), tier, label, label.length > 3),
    `assets/brand/products/${id}.png`,
  );
await browser.close();
console.log(
  `brand:achievements wrote ${ACH.length} achievement and ${PRODUCTS.length} product images`,
);
