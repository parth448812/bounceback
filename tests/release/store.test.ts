// Test Plan §4.23a: App Store listing files for `fastlane ios store` (Release §4, M8).
// deliver uploads these as they are, so the limits App Store Connect enforces are checked here.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const META = join(ROOT, 'fastlane', 'metadata');
const SHOTS = join(ROOT, 'fastlane', 'screenshots', 'en-US');
const REPO = 'https://github.com/parth448812/bounceback/blob/main/';

/** A metadata file's text as App Store Connect counts it (trailing newline dropped). */
function meta(rel: string): string {
  const path = join(META, rel);
  if (!existsSync(path)) throw new Error(`missing fastlane/metadata/${rel}`);
  return readFileSync(path, 'utf8').replace(/\r\n/g, '\n').replace(/\n+$/, '');
}

/** Characters as Apple counts them (code points, so an emoji or ★ is one). */
const len = (s: string): number => Array.from(s).length;

describe('STO-01 store metadata', () => {
  it('STO-01 name, subtitle, keywords, promotional text and description fit their limits', () => {
    const name = meta('en-US/name.txt');
    const subtitle = meta('en-US/subtitle.txt');
    expect(name).toBe('Bounceback Core');
    expect(len(name)).toBeLessThanOrEqual(30);
    expect(len(subtitle)).toBeGreaterThan(0);
    expect(len(subtitle)).toBeLessThanOrEqual(30);
    expect(len(meta('en-US/promotional_text.txt'))).toBeLessThanOrEqual(170);
    const description = meta('en-US/description.txt');
    expect(len(description)).toBeGreaterThan(200);
    expect(len(description)).toBeLessThanOrEqual(4000);
    expect(len(meta('en-US/release_notes.txt'))).toBeLessThanOrEqual(4000);
    for (const f of ['name', 'subtitle', 'promotional_text', 'keywords']) {
      expect(meta(`en-US/${f}.txt`), `${f} is one line`).not.toContain('\n');
    }
  });

  it('STO-01 keywords: at most 100, comma-separated without spaces, no word from the name', () => {
    const keywords = meta('en-US/keywords.txt');
    expect(len(keywords)).toBeLessThanOrEqual(100);
    expect(keywords).not.toMatch(/,\s|\s,|^,|,$|,,/);
    const words = keywords.split(',');
    expect(new Set(words).size).toBe(words.length);
    // The name is indexed already; repeating its words wastes keyword space.
    const nameWords = meta('en-US/name.txt').toLowerCase().split(/\s+/);
    for (const w of words) {
      for (const part of w.toLowerCase().split(/\s+/)) expect(nameWords).not.toContain(part);
    }
  });

  it('STO-01 support and privacy URLs point into the public repo at files that exist', () => {
    for (const [file, target] of [
      ['en-US/support_url.txt', 'SUPPORT.md'],
      ['en-US/privacy_url.txt', 'PRIVACY.md'],
    ] as const) {
      const url = meta(file);
      expect(url).toBe(`${REPO}${target}`);
      expect(existsSync(join(ROOT, url.slice(REPO.length)))).toBe(true);
    }
    // No marketing site exists; a marketing URL would have to point at a real page.
    expect(existsSync(join(META, 'en-US', 'marketing_url.txt'))).toBe(false);
  });

  it('STO-01 category Games: Puzzle and Casual, copyright, and review notes with no contact details', () => {
    expect(meta('primary_category.txt')).toBe('GAMES');
    expect(meta('primary_first_sub_category.txt')).toBe('GAMES_PUZZLE');
    expect(meta('primary_second_sub_category.txt')).toBe('GAMES_CASUAL');
    expect(meta('copyright.txt')).toMatch(/^20\d\d Parth Patel$/);
    const notes = meta('review_information/notes.txt');
    expect(notes).toMatch(/Restore purchases/);
    // Contact details are typed into App Store Connect, never committed.
    expect(notes).not.toMatch(/@|\+?\d[\d\s().-]{7,}\d/);
    for (const f of ['email_address', 'phone_number', 'first_name', 'last_name', 'demo_password']) {
      expect(existsSync(join(META, 'review_information', `${f}.txt`)), f).toBe(false);
    }
  });

  it('STO-01 the ios store lane uploads text and screenshots only: no binary, no submission', () => {
    const fastfile = readFileSync(join(ROOT, 'fastlane', 'Fastfile'), 'utf8');
    const start = fastfile.search(/lane\s+:store\s+do/);
    expect(start).toBeGreaterThan(-1);
    const rest = fastfile.slice(start + 1);
    const end = rest.search(/\n\s*lane\s+:/);
    const body = end < 0 ? rest : rest.slice(0, end);
    expect(body).toMatch(/upload_to_app_store\(|deliver\(/);
    expect(body).toMatch(/skip_binary_upload:\s*true/);
    expect(body).toMatch(/submit_for_review:\s*false/);
    expect(body).toMatch(/overwrite_screenshots:\s*true/);
    expect(body).toMatch(/metadata_path:\s*"fastlane\/metadata"/);
    expect(body).toMatch(/screenshots_path:\s*"fastlane\/screenshots"/);
    expect(body).toMatch(/app_version:\s*app_version/);
    expect(body).not.toMatch(/automatic_release:\s*true/);
  });
});

/** Width, height and colour type from a PNG's IHDR chunk. */
function ihdr(buf: Buffer): { w: number; h: number; depth: number; colorType: number } {
  expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(buf.subarray(12, 16).toString('ascii')).toBe('IHDR');
  return {
    w: buf.readUInt32BE(16),
    h: buf.readUInt32BE(20),
    depth: buf.readUInt8(24),
    colorType: buf.readUInt8(25),
  };
}

describe('STO-02 store screenshots', () => {
  type Size = readonly [number, number];
  const ACCEPTED: Record<'iphone' | 'ipad', readonly Size[]> = {
    iphone: [
      [1320, 2868],
      [1206, 2622],
    ],
    ipad: [[2064, 2752]],
  };
  const files = existsSync(SHOTS) ? readdirSync(SHOTS).filter((f) => !f.startsWith('.')) : [];

  it('STO-02 every screenshot is an 8-bit RGB PNG with no alpha at an accepted size', () => {
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      expect(f, 'PNG only').toMatch(/\.png$/);
      const h = ihdr(readFileSync(join(SHOTS, f)));
      expect({ depth: h.depth, colorType: h.colorType }, f).toEqual({ depth: 8, colorType: 2 });
      const all = [...ACCEPTED.iphone, ...ACCEPTED.ipad];
      expect(
        all.some(([w, hh]) => w === h.w && hh === h.h),
        `${f} is ${h.w}x${h.h}`,
      ).toBe(true);
    }
  });

  it('STO-02 each device has 1 to 10 screenshots, numbered in order', () => {
    for (const [device, sizes] of Object.entries(ACCEPTED)) {
      const mine = files.filter((f) => {
        const h = ihdr(readFileSync(join(SHOTS, f)));
        return sizes.some(([w, hh]) => w === h.w && hh === h.h);
      });
      expect(mine.length, device).toBeGreaterThanOrEqual(1);
      expect(mine.length, device).toBeLessThanOrEqual(10);
      // deliver orders by file name; a numeric prefix keeps the listing in the intended order.
      for (const f of mine) expect(f, device).toMatch(/^\d+_/);
    }
  });
});

describe('STO-04 product page banner', () => {
  // App Store Connect › Product Page › Creative assets: a Header and a Search Results asset, from
  // `pnpm store:banner` (Release §4.3). Apple accepts these two sizes for both.
  const BANNERS = [
    ['header-5244x2950.png', 5244, 2950],
    ['search-3840x1646.png', 3840, 1646],
  ] as const;
  it('STO-04 the header and search banners exist as 8-bit RGB PNGs with no alpha at their exact sizes', () => {
    for (const [f, w, h] of BANNERS) {
      const path = join(ROOT, 'assets', 'brand', 'store', f);
      expect(existsSync(path), f).toBe(true);
      expect(ihdr(readFileSync(path)), f).toEqual({ w, h, depth: 8, colorType: 2 });
    }
  });
});

describe('STO-03 README', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  it('STO-03 every docs/media file is referenced and every referenced one exists', () => {
    const refs = new Set([...readme.matchAll(/docs\/media\/([\w.-]+)/g)].map((m) => m[1]));
    const files = readdirSync(join(ROOT, 'docs', 'media'));
    for (const f of files) expect(refs.has(f), `docs/media/${f} is referenced`).toBe(true);
    for (const r of refs) expect(files, `docs/media/${String(r)} exists`).toContain(r);
  });
  it('STO-03 the Status section names the package.json version', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string };
    const status = readme.split(/^## Status/m)[1]?.split(/^## /m)[0] ?? '';
    expect(status).toContain(pkg.version);
  });
});
