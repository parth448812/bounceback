// Music (GDD §14): two looping tracks written as pure note generators, played live by the Web Audio
// scheduler from a small instrument bank. Orbit (menus) and Pulse (in game, builds with danger).
// All in D major, like the musical hits. Pure and deterministic (MUS-01).
import { bell, epiano, kick, midiHz, noiseHit, normalize, pad, seeded, sub } from './instruments';

import type { TrackId } from './types';

export type { TrackId };
export type InstrumentId = 'epiano' | 'bell' | 'sub' | 'pad' | 'kick' | 'brush' | 'hat';
export const INSTRUMENT_IDS: readonly InstrumentId[] = [
  'epiano',
  'bell',
  'sub',
  'pad',
  'kick',
  'brush',
  'hat',
];
export const PITCHED_INSTRUMENTS: readonly InstrumentId[] = ['epiano', 'bell', 'sub', 'pad'];

export interface MusicEvent {
  /** Absolute beat (loops continue past the track length). */
  beat: number;
  inst: InstrumentId;
  /** MIDI note; 0 for drums. */
  midi: number;
  gain: number;
  pan: number;
  /** Reverb send 0..1. */
  send: number;
}

export interface Track {
  bpm: number;
  /** Loop length in beats (whole bars of 4). */
  beats: number;
}
export const TRACKS: Readonly<Record<TrackId, Track>> = {
  orbit: { bpm: 78, beats: 64 },
  pulse: { bpm: 92, beats: 32 },
};

type Chord = readonly [root: number, tones: readonly number[]];
const ev = (
  beat: number,
  inst: InstrumentId,
  midi: number,
  gain: number,
  pan = 0,
  send = 0.2,
): MusicEvent => ({ beat, inst, midi, gain, pan, send });

// ---- Orbit: calm lofi, 78 bpm, 16 bars ----------------------------------------------------------
const ORBIT_CHORDS: readonly Chord[] = [
  [43, [59, 62, 66, 69, 74]], // Gmaj9
  [42, [57, 61, 64, 69]], // F#m7
  [40, [55, 59, 62, 66]], // Em9
  [45, [55, 59, 62, 64, 67]], // A13sus
];
const MELODY_POOL = [69, 71, 74, 76, 78, 81, 83, 86];
const SWING = 0.125; // binary-exact, so shifted loops compare equal

function orbitBar(bar: number, out: MusicEvent[]): void {
  const at = bar * 4;
  const [root, tones] = ORBIT_CHORDS[bar % 4] ?? ORBIT_CHORDS[0] ?? [43, []];
  tones.forEach((m, k) => out.push(ev(at + k / 64, 'epiano', m, 0.13, -0.4 + k * 0.2, 0.25)));
  if (bar % 2 === 1)
    tones.slice(1).forEach((m) => out.push(ev(at + 2.5 + SWING, 'epiano', m, 0.07, 0, 0.25)));
  out.push(ev(at, 'sub', root, 0.32, 0, 0));
  out.push(ev(at + 3, 'sub', root + 7, 0.18, 0, 0));
  if (bar >= 2) {
    out.push(ev(at, 'kick', 0, 0.42, 0, 0.03));
    out.push(ev(at + 2.5 + SWING, 'kick', 0, 0.3, 0, 0.03));
    out.push(ev(at + 1, 'brush', 0, 0.28, 0, 0.25));
    out.push(ev(at + 3, 'brush', 0, 0.28, 0, 0.25));
    for (let i = 0; i < 8; i++)
      out.push(ev(at + i / 2 + (i % 2 ? SWING : 0), 'hat', 0, i % 2 ? 0.05 : 0.07, 0.4, 0.05));
  }
  if ((bar >= 4 && bar < 8) || bar >= 12) {
    const r = seeded(1000 + bar);
    let idx = 3 + (bar % 3);
    for (const q of [0.5, 1.5, 2, 3.5]) {
      idx = Math.max(0, Math.min(MELODY_POOL.length - 1, idx + Math.floor(r() * 5) - 2));
      if (r() < 0.65) {
        const swing = q % 1 ? SWING : 0;
        out.push(ev(at + q + swing, 'bell', MELODY_POOL[idx] ?? 74, 0.16, r() - 0.5, 0.45));
      }
    }
  }
}

// ---- Pulse: in game, 92 bpm, 8 bars; intensity 1 = danger -----------------------------------------
const PULSE_CALM: readonly Chord[] = [
  [50, [62, 66, 69, 73, 76]], // Dmaj9
  [47, [59, 62, 66, 69, 73]], // Bm9
  [43, [59, 62, 66, 71]], // Gmaj7
  [45, [57, 62, 64, 69]], // Asus
];
const PULSE_TENSE: readonly Chord[] = [
  [46, [58, 62, 65, 70]], // Bb
  [48, [60, 64, 67, 72]], // C
  [46, [58, 62, 65, 70]], // Bb
  [45, [57, 61, 64, 69, 73]], // A
];

function pulseBar(bar: number, intensity: 0 | 1, out: MusicEvent[]): void {
  const at = bar * 4;
  const chords = intensity ? PULSE_TENSE : PULSE_CALM;
  const [root, tones] = chords[bar % 4] ?? chords[0] ?? [50, []];
  for (const half of [0, 2])
    tones.forEach((m, k) => out.push(ev(at + half, 'pad', m, 0.09, -0.5 + k * 0.25, 0.4)));
  const div = intensity ? 16 : 8;
  for (let i = 0; i < div; i++) {
    const m = (tones[(i * 2 + (i >> 2)) % tones.length] ?? root) + 12;
    const g = (intensity ? 0.1 : 0.08) * (i % 4 === 0 ? 1.3 : 1);
    out.push(ev(at + (i * 4) / div, 'bell', m, g, ((i % 5) - 2) * 0.2, 0.3));
  }
  out.push(ev(at, 'sub', root, intensity ? 0.1 : 0.14, 0, 0));
  if (intensity) {
    for (const q of [0, 2]) {
      out.push(ev(at + q, 'kick', 0, 0.45, 0, 0.05));
      out.push(ev(at + q + 0.3, 'kick', 0, 0.28, 0, 0.05));
    }
    for (let i = 0; i < 8; i++) out.push(ev(at + i / 2, 'sub', root, 0.12, 0, 0));
    for (let i = 0; i < 16; i++) out.push(ev(at + i / 4, 'hat', 0, i % 2 ? 0.06 : 0.1, 0.3, 0.1));
  }
}

function barEvents(id: TrackId, bar: number, intensity: 0 | 1, out: MusicEvent[]): void {
  if (id === 'orbit') orbitBar(bar, out);
  else pulseBar(bar, intensity, out);
}

/**
 * Every note of `id` whose beat is in [from, to), in beat order, with absolute beats (the loop
 * repeats forever). Appends to and returns `out`.
 */
export function eventsBetween(
  id: TrackId,
  from: number,
  to: number,
  intensity: 0 | 1,
  out: MusicEvent[],
): MusicEvent[] {
  const { beats } = TRACKS[id];
  const bars = beats / 4;
  const start = out.length;
  const scratch: MusicEvent[] = [];
  // A bar's notes can spill a little past its last beat (swing), so look one bar back.
  for (let b = Math.floor(from / 4) - 1; b * 4 < to; b++) {
    if (b < 0) continue;
    scratch.length = 0;
    barEvents(id, ((b % bars) + bars) % bars, intensity, scratch);
    const shift = (b - (b % bars)) * 4;
    for (const e of scratch) {
      const beat = e.beat + shift;
      if (beat >= from && beat < to) out.push({ ...e, beat });
    }
  }
  const mine = out.splice(start).sort((a, b) => a.beat - b.beat);
  out.push(...mine);
  return out;
}

// ---- instrument bank -----------------------------------------------------------------------------
/** Roots each instrument is rendered at; a note plays from the nearest one. */
export const BANK_ROOTS: Readonly<Record<InstrumentId, readonly number[]>> = {
  epiano: [55, 67],
  bell: [74, 86],
  sub: [40, 50],
  pad: [57, 69],
  kick: [0],
  brush: [0],
  hat: [0],
};

function renderInstrument(inst: InstrumentId, root: number, rate: number): Float32Array {
  const f = midiHz(root);
  switch (inst) {
    case 'epiano':
      return epiano(f, rate, 2.2, 0.8);
    case 'bell':
      return bell(f, rate, { dur: 0.8, ratio: 3.5, index: 1.4, decay: 0.35 });
    case 'sub':
      return sub(f, rate, 1, 0.6);
    case 'pad':
      return pad(f, rate, 1.9, 0.5, 1100);
    case 'kick':
      return kick(rate, 95, 45, 0.2);
    case 'brush':
      return noiseHit(rate, { type: 'bp', f: 2200, q: 0.6, decay: 0.07, dur: 0.3, seed: 11 });
    case 'hat':
      return noiseHit(rate, { type: 'hp', f: 6500, decay: 0.02, dur: 0.08, seed: 12 });
  }
}

/** Render every instrument at every root, keyed `inst:root`, normalized to a 0.9 peak. */
export function renderBank(rate: number): Map<string, Float32Array> {
  const bank = new Map<string, Float32Array>();
  for (const inst of INSTRUMENT_IDS)
    for (const root of BANK_ROOTS[inst])
      bank.set(`${inst}:${root}`, normalize(renderInstrument(inst, root, rate)));
  return bank;
}

/** Memory the bank takes as 16-bit samples (the GDD §14 640 KB budget). */
export function bankBytes(rate: number): number {
  let n = 0;
  for (const a of renderBank(rate).values()) n += a.length;
  return n * 2;
}

/** The bank key and playback rate for a note. */
export function bankVoice(inst: InstrumentId, midi: number): { key: string; rate: number } {
  const roots = BANK_ROOTS[inst];
  let root = roots[0] ?? 0;
  for (const r of roots) if (Math.abs(r - midi) < Math.abs(root - midi)) root = r;
  return { key: `${inst}:${root}`, rate: midi === 0 ? 1 : Math.pow(2, (midi - root) / 12) };
}
