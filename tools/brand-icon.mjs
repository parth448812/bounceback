// Exports the app icon (Release §2.4, REL-05): renders assets/brand/app-icon.svg at 1024×1024 in
// Chromium, drops alpha, and writes an 8-bit RGB PNG to assets/brand/app-icon-1024.png and the
// iOS AppIcon set. Usage: pnpm brand:icon   (PW_CHROMIUM_PATH overrides the browser binary)
/* global document, Image */
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const ROOT = join(import.meta.dirname, '..');
const SIZE = 1024;
const OUTS = [
  'assets/brand/app-icon-1024.png',
  'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png',
];

const svg = readFileSync(join(ROOT, 'assets/brand/app-icon.svg'), 'utf8');
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
);
const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
await page.setContent('<html><body style="margin:0"></body></html>');
const rgba = await page.evaluate(
  async ({ svg, size }) => {
    const img = new Image();
    img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    return Array.from(ctx.getImageData(0, 0, size, size).data);
  },
  { svg, size: SIZE },
);
await browser.close();

// PNG: colour type 2 (RGB), 8-bit, filter 0 on every row.
const raw = Buffer.alloc(SIZE * (SIZE * 3 + 1));
for (let y = 0; y < SIZE; y++) {
  const row = y * (SIZE * 3 + 1);
  for (let x = 0; x < SIZE; x++) {
    const i = (y * SIZE + x) * 4;
    raw[row + 1 + x * 3] = rgba[i] ?? 0;
    raw[row + 2 + x * 3] = rgba[i + 1] ?? 0;
    raw[row + 3 + x * 3] = rgba[i + 2] ?? 0;
  }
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
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // RGB, no alpha
const png = Buffer.concat([
  Buffer.from('89504e470d0a1a0a', 'hex'),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
for (const out of OUTS) writeFileSync(join(ROOT, out), png);
console.log(`brand:icon wrote ${OUTS.join(', ')} (${png.length} bytes)`);
