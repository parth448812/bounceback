// Coin-pack art (GDD §13 Shop › Coins): a pouch, a bag, a chest and a vault, each spilling coins.
// SVG markup shared by the Shop cards and the 1024 product images (`tools/brand-badges.mjs`), drawn
// in a 1024 square; the art fills about PACK_VIEWBOX. Ids are prefixed `pk-` so several cards can
// sit on one page next to the ball skins' own gradients.

export type PackKind = 'pouch' | 'bag' | 'chest' | 'vault';

/** The part of the 1024 square that holds the art (spilled coins included). */
export const PACK_VIEWBOX = '262 236 500 420';

/** Gradients the art refers to; put them in a `<defs>` of each SVG that draws a pack. */
export const PACK_DEFS = `
  <radialGradient id="pk-coin" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#fff6c8"/><stop offset=".35" stop-color="#ffc53d"/><stop offset="1" stop-color="#d0821f"/></radialGradient>
  <linearGradient id="pk-leather" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e09a55"/><stop offset=".6" stop-color="#b0612a"/><stop offset="1" stop-color="#7a3f18"/></linearGradient>
  <linearGradient id="pk-sack" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6e2b0"/><stop offset=".6" stop-color="#d8b06a"/><stop offset="1" stop-color="#a87a3a"/></linearGradient>
  <linearGradient id="pk-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a5582a"/><stop offset="1" stop-color="#5e2c10"/></linearGradient>
  <linearGradient id="pk-band" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2b0"/><stop offset=".5" stop-color="#ffc53d"/><stop offset="1" stop-color="#c47e18"/></linearGradient>
  <linearGradient id="pk-steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e6edf8"/><stop offset=".5" stop-color="#9aa8c2"/><stop offset="1" stop-color="#4f5d7a"/></linearGradient>
  <radialGradient id="pk-vault" cx="50%" cy="70%" r="70%"><stop offset="0" stop-color="#6b4a12"/><stop offset="1" stop-color="#141a2e"/></radialGradient>
  <radialGradient id="pk-shine"><stop offset="0" stop-color="#ffd66b" stop-opacity=".55"/><stop offset="1" stop-color="#ffd66b" stop-opacity="0"/></radialGradient>`;

const coin = (cx: number, cy: number, r: number): string => `
  <g transform="translate(${cx} ${cy})">
    <circle r="${r}" fill="url(#pk-coin)" stroke="#a8650f" stroke-width="${r * 0.08}"/>
    <circle r="${r * 0.72}" fill="none" stroke="#fff2b0" stroke-opacity=".55" stroke-width="${r * 0.06}"/>
    <ellipse cx="${-r * 0.3}" cy="${-r * 0.35}" rx="${r * 0.28}" ry="${r * 0.16}" fill="#fffbe6" opacity=".7" transform="rotate(-30)"/>
  </g>`;

/** A coin seen edge-on in a stack (ellipse top + rim). */
const stack = (x: number, base: number, n: number, r: number): string =>
  Array.from({ length: n }, (_, i) => {
    const y = base - i * r * 0.32;
    return `<ellipse cx="${x}" cy="${y + r * 0.16}" rx="${r}" ry="${r * 0.36}" fill="#b8741c"/>
      <ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.36}" fill="url(#pk-coin)" stroke="#a8650f" stroke-width="3"/>`;
  }).join('');

const spill = (spots: readonly (readonly [number, number, number, number?])[]): string =>
  spots
    .map(([x, y, r, rot = 0]) => `<g transform="rotate(${rot} ${x} ${y})">${coin(x, y, r)}</g>`)
    .join('');

const sparkle = (x: number, y: number, s: number): string =>
  `<path class="pk-spark" transform="translate(${x} ${y}) scale(${s})" d="M0-40 C4-8 8-4 40 0 C8 4 4 8 0 40 C-4 8-8 4-40 0 C-8-4-4-8 0-40Z" fill="#fff8d6"/>`;

/** Pack art named after the pack: a pouch, a bag, a chest and a vault, each spilling coins. */
export function packArt(kind: PackKind): string {
  switch (kind) {
    case 'pouch':
      return `
        <ellipse cx="512" cy="618" rx="190" ry="26" fill="#000" opacity=".35"/>
        <path d="M454 352 C420 392 372 438 372 512 C372 590 438 626 512 626 C586 626 652 590 652 512 C652 438 604 392 570 352Z"
          fill="url(#pk-leather)" stroke="#5a2c10" stroke-width="8"/>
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
          fill="url(#pk-sack)" stroke="#7a5520" stroke-width="8"/>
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
        <circle cx="512" cy="512" r="72" fill="url(#pk-coin)" stroke="#a8650f" stroke-width="8"/>
        <circle cx="512" cy="512" r="50" fill="none" stroke="#fff2b0" stroke-opacity=".6" stroke-width="6"/>
        <text x="512" y="545" text-anchor="middle" font-family="Fredoka, F, sans-serif" font-weight="700" font-size="92" fill="#a8650f">B</text>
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
        <circle cx="512" cy="420" r="210" fill="url(#pk-shine)"/>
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
        <rect x="342" y="440" width="340" height="186" rx="18" fill="url(#pk-wood)" stroke="#2c1406" stroke-width="8"/>
        <rect x="342" y="440" width="340" height="34" rx="12" fill="url(#pk-band)" stroke="#7a4a10" stroke-width="5"/>
        <rect x="380" y="440" width="34" height="186" fill="url(#pk-band)" stroke="#7a4a10" stroke-width="5"/>
        <rect x="610" y="440" width="34" height="186" fill="url(#pk-band)" stroke="#7a4a10" stroke-width="5"/>
        <rect x="476" y="474" width="72" height="84" rx="12" fill="url(#pk-band)" stroke="#7a4a10" stroke-width="6"/>
        <path d="M512 500 a14 14 0 1 1 0.1 0 M506 512 L500 538 L524 538 L518 512Z" fill="#4a230d"/>
        ${spill([
          [300, 606, 46, -20],
          [726, 600, 48, 16],
          [672, 640, 36, 0],
        ])}
        ${sparkle(330, 300, 1)}${sparkle(700, 330, 0.8)}${sparkle(512, 250, 0.7)}`;
    case 'vault':
      return `
        <circle cx="486" cy="452" r="230" fill="url(#pk-shine)"/>
        <ellipse cx="512" cy="632" rx="270" ry="26" fill="#000" opacity=".35"/>
        <rect x="318" y="272" width="388" height="358" rx="36" fill="url(#pk-steel)" stroke="#2b3550" stroke-width="10"/>
        <rect x="338" y="292" width="348" height="318" rx="26" fill="none" stroke="#e6edf8" stroke-opacity=".35" stroke-width="4"/>
        <circle cx="490" cy="452" r="138" fill="#141a2e" stroke="#5d6b85" stroke-width="16"/>
        <circle cx="490" cy="452" r="122" fill="url(#pk-vault)"/>
        ${stack(430, 520, 6, 38)}${stack(540, 524, 8, 38)}${stack(488, 552, 4, 38)}
        <path d="M630 324 C690 336 720 390 720 452 C720 514 690 568 630 580 L620 562 C664 548 690 504 690 452 C690 400 664 356 620 342Z"
          fill="url(#pk-steel)" stroke="#2b3550" stroke-width="8"/>
        <ellipse cx="704" cy="452" rx="34" ry="120" fill="url(#pk-steel)" stroke="#2b3550" stroke-width="8"/>
        <g stroke="#2b3550" stroke-width="8" stroke-linecap="round"><path d="M704 392 L704 512"/><path d="M684 452 L724 452"/></g>
        <circle cx="704" cy="452" r="14" fill="#e6edf8" stroke="#2b3550" stroke-width="6"/>
        ${[0, 1, 2, 3, 4, 5, 6, 7].map((i: number) => `<circle cx="${490 + Math.cos((i * Math.PI) / 4) * 158}" cy="${452 + Math.sin((i * Math.PI) / 4) * 158}" r="9" fill="#e6edf8" stroke="#2b3550" stroke-width="4"/>`).join('')}
        ${spill([
          [312, 610, 48, -14],
          [372, 630, 40, 10],
          [690, 616, 46, 18],
          [748, 588, 36, -6],
        ])}
        ${sparkle(350, 300, 0.9)}${sparkle(470, 400, 0.6)}${sparkle(560, 470, 0.5)}`;
  }
}
