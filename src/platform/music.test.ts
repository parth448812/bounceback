import { describe, expect, it } from 'vitest';
import { AUDIO_RATE } from './soundPacks';
import {
  BANK_ROOTS,
  INSTRUMENT_IDS,
  PITCHED_INSTRUMENTS,
  TRACKS,
  TRACK_INSTRUMENTS,
  MENU_TRACKS,
  bankBytes,
  eventsBetween,
  renderBank,
  type MusicEvent,
  type TrackId,
} from './music';

const D_MAJOR = new Set([2, 4, 6, 7, 9, 11, 1]);
const all = (id: TrackId, intensity: 0 | 1) =>
  eventsBetween(id, 0, TRACKS[id].beats, intensity, []);

describe('music tracks (GDD §14)', () => {
  it('MUS-01 eventsBetween is pure, ordered, wraps at the loop, stays in D major; danger adds layers; the bank fits 640 KB', () => {
    for (const id of ['orbit', 'pulse'] as const) {
      const t = TRACKS[id];
      expect(t.beats % 4).toBe(0);
      const a = all(id, 0);
      expect(a.length).toBeGreaterThan(t.beats); // more than one note a beat
      expect(all(id, 0)).toEqual(a);
      for (let i = 1; i < a.length; i++)
        expect(a[i]?.beat ?? 0).toBeGreaterThanOrEqual(a[i - 1]?.beat ?? 0);
      for (const e of a) {
        expect(e.beat).toBeGreaterThanOrEqual(0);
        expect(e.beat).toBeLessThan(t.beats);
        expect(INSTRUMENT_IDS).toContain(e.inst);
        if (PITCHED_INSTRUMENTS.includes(e.inst))
          expect(D_MAJOR.has(e.midi % 12), `${id} ${e.inst} ${e.midi}`).toBe(true);
      }
      // A window inside the next loop is the first loop shifted by its length.
      const next = eventsBetween(id, t.beats, t.beats * 2, 0, []);
      expect(next.map((e) => e.beat - t.beats)).toEqual(a.map((e) => e.beat));
      // A window across the loop point equals its two halves.
      const across = eventsBetween(id, t.beats - 3, t.beats + 5, 0, []);
      const halves = [
        ...eventsBetween(id, t.beats - 3, t.beats, 0, []),
        ...eventsBetween(id, t.beats, t.beats + 5, 0, []),
      ];
      expect(across).toEqual(halves);
      // Half-open window: [from, to).
      const w = eventsBetween(id, 2, 3, 0, []);
      for (const e of w) {
        expect(e.beat).toBeGreaterThanOrEqual(2);
        expect(e.beat).toBeLessThan(3);
      }
    }
    const count = (es: MusicEvent[], inst: string) => es.filter((e) => e.inst === inst).length;
    const calm = all('pulse', 0);
    const danger = all('pulse', 1);
    expect(count(calm, 'kick')).toBe(0);
    expect(count(calm, 'hat')).toBe(0);
    expect(count(danger, 'kick')).toBeGreaterThan(0);
    expect(count(danger, 'hat')).toBeGreaterThan(0);
    expect(count(danger, 'sub')).toBeGreaterThan(count(calm, 'sub'));

    // The bank: every instrument at every root, rendered and bounded.
    const bank = renderBank(AUDIO_RATE);
    let total = 0;
    for (const inst of INSTRUMENT_IDS) {
      for (const root of BANK_ROOTS[inst]) {
        const b = bank.get(`${inst}:${root}`);
        expect(b, `${inst}:${root}`).toBeDefined();
        let peak = 0;
        for (const s of b ?? []) peak = Math.max(peak, Math.abs(s));
        expect(peak, `${inst}:${root}`).toBeGreaterThan(0.05);
        expect(peak, `${inst}:${root}`).toBeLessThanOrEqual(1);
        total += b?.length ?? 0;
      }
    }
    expect(bankBytes(AUDIO_RATE)).toBe(total * 2);
    const base = [...new Set([...TRACK_INSTRUMENTS.orbit, ...TRACK_INSTRUMENTS.pulse])];
    expect(bankBytes(AUDIO_RATE, base)).toBeLessThanOrEqual(640 * 1024);
  });

  it('MUS-05 the nine menu beats follow the track rules, use only their instruments and fit the budget', () => {
    expect(MENU_TRACKS).toEqual([
      'orbit',
      'pulse',
      'glowup',
      'lavalamp',
      'bayou',
      'corner',
      'summer',
      'neon',
      'sunset',
      'island',
      'rooftop',
    ]);
    // Orbit and Pulse (whose danger chords leave D major on purpose) are MUS-01's.
    for (const id of MENU_TRACKS.filter((t) => t !== 'orbit' && t !== 'pulse')) {
      const t = TRACKS[id];
      expect(t.beats % 4).toBe(0);
      const a = all(id, 0);
      expect(a.length, id).toBeGreaterThan(t.beats);
      expect(all(id, 0)).toEqual(a);
      for (let i = 1; i < a.length; i++)
        expect(a[i]?.beat ?? 0).toBeGreaterThanOrEqual(a[i - 1]?.beat ?? 0);
      for (const e of a) {
        expect(TRACK_INSTRUMENTS[id], `${id} ${e.inst}`).toContain(e.inst);
        if (PITCHED_INSTRUMENTS.includes(e.inst))
          expect(D_MAJOR.has(e.midi % 12), `${id} ${e.inst} ${e.midi}`).toBe(true);
      }
      const next = eventsBetween(id, t.beats, t.beats * 2, 0, []);
      expect(next.map((e) => e.beat - t.beats)).toEqual(a.map((e) => e.beat));
      const across = eventsBetween(id, t.beats - 3, t.beats + 5, 0, []);
      expect(across).toEqual([
        ...eventsBetween(id, t.beats - 3, t.beats, 0, []),
        ...eventsBetween(id, t.beats, t.beats + 5, 0, []),
      ]);
      // Drums from the first loop on (an intro may hold them back a few bars).
      expect(
        a.some((e) => e.inst === 'kick' || e.inst === 'e808'),
        id,
      ).toBe(true);
      expect(bankBytes(AUDIO_RATE, TRACK_INSTRUMENTS[id]), id).toBeLessThanOrEqual(640 * 1024);
    }
    for (const id of Object.keys(TRACKS) as TrackId[])
      for (const inst of TRACK_INSTRUMENTS[id]) expect(INSTRUMENT_IDS).toContain(inst);
    expect(bankBytes(AUDIO_RATE)).toBeLessThanOrEqual(1.5 * 1024 * 1024);
  });
});
