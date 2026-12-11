// Test Plan §4.23c STO-05: the App Store App Preview videos from `pnpm store:video` (Release §4).
// The MP4 boxes are read directly (no ffprobe in CI): the movie's length from `mvhd`, and the
// video track's display size from its `tkhd` (the track whose `hdlr` is `vide`).
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = join(import.meta.dirname, '..', '..', 'assets', 'brand', 'previews');

/** The App Store preview sizes (portrait): iPhone 6.9"/6.5" and iPad 13". */
const PREVIEWS = [
  { file: 'iphone-886x1920.mp4', w: 886, h: 1920 },
  { file: 'ipad-1200x1600.mp4', w: 1200, h: 1600 },
] as const;

interface Box {
  type: string;
  start: number;
  end: number;
}

/** The boxes directly inside [start, end). */
function boxes(buf: Buffer, start: number, end: number): Box[] {
  const out: Box[] = [];
  let pos = start;
  while (pos + 8 <= end) {
    let size = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    let head = 8;
    if (size === 1) {
      size = Number(buf.readBigUInt64BE(pos + 8));
      head = 16;
    } else if (size === 0) size = end - pos;
    if (size < head || pos + size > end) throw new Error(`bad ${type} box at ${pos}`);
    out.push({ type, start: pos + head, end: pos + size });
    pos += size;
  }
  return out;
}

const child = (buf: Buffer, b: Box, type: string): Box | undefined =>
  boxes(buf, b.start, b.end).find((c) => c.type === type);

interface Movie {
  seconds: number;
  video: { w: number; h: number }[];
  audio: number;
}

function readMovie(path: string): Movie {
  const buf = readFileSync(path);
  const top = boxes(buf, 0, buf.length);
  expect(top.some((b) => b.type === 'ftyp')).toBe(true);
  const moov = top.find((b) => b.type === 'moov');
  if (!moov) throw new Error('no moov box');
  const mvhd = child(buf, moov, 'mvhd');
  if (!mvhd) throw new Error('no mvhd box');
  const v1 = buf[mvhd.start] === 1;
  const timescale = buf.readUInt32BE(mvhd.start + (v1 ? 20 : 12));
  const duration = v1
    ? Number(buf.readBigUInt64BE(mvhd.start + 24))
    : buf.readUInt32BE(mvhd.start + 16);
  const movie: Movie = { seconds: duration / timescale, video: [], audio: 0 };
  for (const trak of boxes(buf, moov.start, moov.end).filter((b) => b.type === 'trak')) {
    const mdia = child(buf, trak, 'mdia');
    const hdlr = mdia && child(buf, mdia, 'hdlr');
    const tkhd = child(buf, trak, 'tkhd');
    if (!hdlr || !tkhd) continue;
    const handler = buf.toString('latin1', hdlr.start + 8, hdlr.start + 12);
    if (handler === 'soun') movie.audio++;
    if (handler !== 'vide') continue;
    // tkhd ends with width and height as 16.16 fixed point.
    movie.video.push({
      w: buf.readUInt32BE(tkhd.end - 8) / 65536,
      h: buf.readUInt32BE(tkhd.end - 4) / 65536,
    });
  }
  return movie;
}

describe('STO-05 App Store preview videos', () => {
  for (const p of PREVIEWS) {
    it(`STO-05 ${p.file}: 15–30 s, one ${p.w}×${p.h} video track and an audio track`, () => {
      const path = join(DIR, p.file);
      expect(existsSync(path), `${p.file} (run pnpm store:video)`).toBe(true);
      const m = readMovie(path);
      expect(m.seconds).toBeGreaterThanOrEqual(15);
      expect(m.seconds).toBeLessThanOrEqual(30);
      expect(m.video).toEqual([{ w: p.w, h: p.h }]);
      expect(m.audio).toBe(1);
      // App Store Connect takes up to 500 MB; the repo keeps them small.
      expect(statSync(path).size).toBeLessThan(25 * 1024 * 1024);
    });

    it(`STO-05 ${p.file}: a poster PNG at the same size`, () => {
      const path = join(DIR, p.file.replace('.mp4', '-poster.png'));
      expect(existsSync(path)).toBe(true);
      const png = readFileSync(path);
      expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([p.w, p.h]);
    });
  }
});
