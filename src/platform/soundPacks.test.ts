import { describe, expect, it } from 'vitest';
import {
  AUDIO_RATE,
  CUES,
  CUE_IDS,
  PACK_IDS,
  PITCHED_VOICES,
  VOICE_IDS,
  packBytes,
  renderPack,
} from './soundPacks';
import type { SfxId } from './types';

const SFX: SfxId[] = [
  'hit',
  'pop',
  'boing',
  'ring',
  'coin',
  'laser',
  'boom',
  'boost',
  'split',
  'portal',
  'core',
  'ability',
];
/** Pitch classes of D major: D E F# G A B C#. */
const D_MAJOR = new Set([2, 4, 6, 7, 9, 11, 1]);

describe('sound packs (GDD §14)', () => {
  it('SFX-01 every pack renders all voices: 30–2000 ms, peak in (0.05, 1], no clicks, finite, deterministic, ≤ 256 KB', () => {
    expect(PACK_IDS).toEqual(['glass', 'wood', 'paper', 'retro']);
    for (const pack of PACK_IDS) {
      const v = renderPack(pack, AUDIO_RATE);
      expect(Object.keys(v).sort(), pack).toEqual([...VOICE_IDS].sort());
      let total = 0;
      for (const id of VOICE_IDS) {
        const a = v[id];
        const ms = (a.length / AUDIO_RATE) * 1000;
        expect(ms, `${pack}.${id}`).toBeGreaterThanOrEqual(30);
        expect(ms, `${pack}.${id}`).toBeLessThanOrEqual(2000);
        let peak = 0;
        for (const s of a) {
          expect(Number.isFinite(s)).toBe(true);
          peak = Math.max(peak, Math.abs(s));
        }
        expect(peak, `${pack}.${id}`).toBeGreaterThan(0.05);
        expect(peak, `${pack}.${id}`).toBeLessThanOrEqual(1);
        expect(Math.abs(a[0] ?? 1), `${pack}.${id} start`).toBeLessThan(0.02);
        expect(Math.abs(a[a.length - 1] ?? 1), `${pack}.${id} end`).toBeLessThan(0.02);
        total += a.length;
      }
      expect(renderPack(pack, AUDIO_RATE)).toEqual(v);
      expect(packBytes(pack, AUDIO_RATE)).toBe(total * 2);
      expect(packBytes(pack, AUDIO_RATE)).toBeLessThanOrEqual(256 * 1024);
    }
  });

  it('SFX-04 every cue plays rendered voices, pitched notes stay in D major, Core is Bounce-back and startup climbs Dmaj9', () => {
    expect([...CUE_IDS].sort()).toEqual([...SFX, 'startup'].sort());
    for (const id of CUE_IDS) {
      const notes = CUES[id];
      expect(notes.length, id).toBeGreaterThan(0);
      for (const n of notes) {
        expect(VOICE_IDS, id).toContain(n.voice);
        expect(n.at, id).toBeGreaterThanOrEqual(0);
        expect(n.gain, id).toBeGreaterThan(0);
        expect(Math.abs(n.pan), id).toBeLessThanOrEqual(1);
        if (PITCHED_VOICES.includes(n.voice)) {
          expect(n.midi, id).toBeDefined();
          expect(D_MAJOR.has((n.midi ?? 0) % 12), `${id} midi ${n.midi}`).toBe(true);
        }
      }
    }
    // Bounce-back: six bounces whose gaps shrink, climbing overall, then a chord.
    const core = CUES.core.filter((n) => n.voice === 'note' || n.voice === 'noteHi');
    const bounces = core.slice(0, 6);
    const gaps = bounces.slice(1).map((n, i) => n.at - (bounces[i]?.at ?? 0));
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThan(gaps[i - 1] ?? 0);
    expect(bounces[5]?.midi ?? 0).toBeGreaterThan(bounces[0]?.midi ?? 0);
    const chord = core.slice(6);
    expect(chord.length).toBeGreaterThanOrEqual(3);
    const chordStart = chord[0]?.at ?? 0;
    for (const n of chord) expect(n.at - chordStart).toBeLessThan(0.06);
    // Startup: the dreamy arpeggio D F# A C# E rising.
    const up = CUES.startup.filter((n) => n.voice === 'note' || n.voice === 'noteHi');
    expect(up.map((n) => (n.midi ?? 0) % 12).slice(0, 5)).toEqual([2, 6, 9, 1, 4]);
    for (let i = 1; i < 5; i++) expect(up[i]?.midi ?? 0).toBeGreaterThan(up[i - 1]?.midi ?? 0);
  });
});
