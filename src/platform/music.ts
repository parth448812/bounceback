// Music (GDD §14): two looping tracks written as pure note generators, played live by the Web Audio
// scheduler from a small instrument bank. Orbit (menus) and Pulse (in game, builds with danger).
// All in D major, like the musical hits. Pure and deterministic (MUS-01).
import {
  bass808,
  bell,
  clap,
  dirt,
  epiano,
  kick,
  marimba,
  midiHz,
  mix,
  noiseHit,
  normalize,
  pad,
  pluck,
  seeded,
  snare,
  stab,
  sub,
  sweep,
  vox,
} from './instruments';
import { MENU_MUSIC, type MenuTrackId } from '../content/menuMusic';

import type { TrackId } from './types';

export type { TrackId };
export type InstrumentId =
  | 'epiano'
  | 'bell'
  | 'sub'
  | 'pad'
  | 'kick'
  | 'brush'
  | 'hat'
  | 'e808'
  | 'guitar'
  | 'piano'
  | 'stab'
  | 'synth'
  | 'clap'
  | 'snare'
  | 'ohat'
  | 'dirt'
  | 'bass'
  | 'marimba'
  | 'vox'
  | 'hey'
  | 'brass'
  | 'rim'
  | 'shaker'
  | 'crash';
export const INSTRUMENT_IDS: readonly InstrumentId[] = [
  'epiano',
  'bell',
  'sub',
  'pad',
  'kick',
  'brush',
  'hat',
  'e808',
  'guitar',
  'piano',
  'stab',
  'synth',
  'clap',
  'snare',
  'ohat',
  'dirt',
  'bass',
  'marimba',
  'vox',
  'hey',
  'brass',
  'rim',
  'shaker',
  'crash',
];
export const PITCHED_INSTRUMENTS: readonly InstrumentId[] = [
  'epiano',
  'bell',
  'sub',
  'pad',
  'e808',
  'guitar',
  'piano',
  'stab',
  'synth',
  'dirt',
  'bass',
  'marimba',
  'vox',
  'hey',
  'brass',
];

/** Menu music choices (GDD §14.6), derived from content. */
export type { MenuTrackId };
export const MENU_TRACKS: readonly MenuTrackId[] = MENU_MUSIC.map((m) => m.id);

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
  glowup: { bpm: 140, beats: 64 },
  lavalamp: { bpm: 150, beats: 64 },
  bayou: { bpm: 76, beats: 32 },
  corner: { bpm: 92, beats: 64 },
  summer: { bpm: 150, beats: 64 },
  neon: { bpm: 116, beats: 64 },
  sunset: { bpm: 100, beats: 32 },
  island: { bpm: 104, beats: 64 },
  rooftop: { bpm: 140, beats: 64 },
};

/** The instruments each track plays; the engine renders only what the current track needs. */
export const TRACK_INSTRUMENTS: Readonly<Record<TrackId, readonly InstrumentId[]>> = {
  orbit: ['epiano', 'bell', 'sub', 'kick', 'brush', 'hat'],
  pulse: ['pad', 'bell', 'sub', 'kick', 'hat'],
  glowup: ['guitar', 'e808', 'kick', 'clap', 'snare', 'hat'],
  lavalamp: ['pad', 'synth', 'e808', 'kick', 'snare', 'hat'],
  bayou: ['stab', 'piano', 'e808', 'kick', 'clap', 'hat'],
  corner: ['piano', 'stab', 'e808', 'kick', 'clap', 'hat', 'ohat'],
  summer: ['dirt', 'guitar', 'bass', 'kick', 'snare', 'hat', 'ohat', 'crash'],
  neon: ['pad', 'stab', 'sub', 'bell', 'synth', 'kick', 'clap', 'snare', 'hat', 'ohat', 'crash'],
  sunset: ['bass', 'stab', 'epiano', 'brass', 'kick', 'snare', 'hat', 'ohat', 'crash'],
  island: ['epiano', 'marimba', 'vox', 'sub', 'kick', 'snare', 'rim', 'shaker', 'crash'],
  rooftop: ['stab', 'bell', 'e808', 'kick', 'clap', 'hey', 'hat', 'ohat', 'crash'],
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

// ---- Menu beats (original; only a production feel is borrowed, GDD §14) -------------------------
/** Trap hats: `steps` per bar, with seeded triplet/32nd rolls on some off-steps (on a 1/64-beat
 * grid, so beats stay binary-exact and loops compare equal). */
function trapHats(
  at: number,
  bar: number,
  steps: number,
  gain: number,
  rolls: number,
  out: MusicEvent[],
): void {
  const r = seeded(500 + bar);
  const step = 4 / steps;
  for (let i = 0; i < steps; i++) {
    const t = at + i * step;
    if (i % 4 === 3 && r() < rolls) {
      const n = r() < 0.5 ? 3 : 4;
      for (let k = 0; k < n; k++)
        out.push(
          ev(
            t + Math.round(((k * step) / n) * 64) / 64,
            'hat',
            0,
            gain * (0.6 + (0.4 * k) / n),
            0.35,
            0.05,
          ),
        );
    } else out.push(ev(t, 'hat', 0, gain * (i % 2 ? 0.7 : 1), 0.35, 0.05));
  }
}

const GLOW: readonly Chord[] = [
  [47, [59, 62, 66, 71]], // Bm
  [43, [59, 62, 67, 71]], // G
  [50, [57, 62, 66, 69]], // D
  [45, [57, 61, 64, 69]], // A
];
/** Glow Up: picked guitar loop, half-time trap drums, round 808. 140 bpm, 16 bars. */
function glowBar(bar: number, out: MusicEvent[]): void {
  const at = bar * 4;
  const [root, ch] = GLOW[bar % 4] ?? [47, []];
  [0, 2, 1, 3, 2, 1, 3, 2].forEach((k, i) => {
    out.push(ev(at + i / 2, 'guitar', (ch[k] ?? root) + 12, 0.22, i % 2 ? 0.3 : -0.3, 0.3));
  });
  if (bar < 4) return;
  out.push(ev(at, 'e808', root - 12, 0.4, 0, 0));
  out.push(ev(at + 2.5, 'e808', root - 12, 0.3, 0, 0));
  out.push(ev(at, 'kick', 0, 0.35, 0, 0));
  out.push(ev(at + 2, 'clap', 0, 0.35, 0, 0.25));
  out.push(ev(at + 2, 'snare', 0, 0.2, 0, 0.25));
  trapHats(at, bar, 8, 0.08, 0.25, out);
}

const LAVA: readonly Chord[] = [
  [40, [55, 59, 62, 66, 69]], // Em9
  [47, [57, 62, 66, 69, 73]], // Bm9
  [43, [59, 62, 66, 69, 74]], // Gmaj9
  [42, [57, 61, 64, 69]], // F#m7
];
/** Lava Lamp: spacey warbly lead over pads, deep 808, sparse hats. 150 bpm half-time, 16 bars. */
function lavaBar(bar: number, out: MusicEvent[]): void {
  const at = bar * 4;
  const [root, ch] = LAVA[bar % 4] ?? [40, []];
  for (const half of [0, 2])
    ch.forEach((m, k) => out.push(ev(at + half, 'pad', m, 0.07, -0.6 + k * 0.3, 0.6)));
  const r = seeded(700 + bar);
  for (const q of [0.5, 1.75, 3]) {
    const m = (ch[Math.floor(r() * ch.length)] ?? root) + 12;
    out.push(ev(at + q, 'synth', m, 0.14, r() - 0.5, 0.6));
  }
  if (bar < 4) return;
  out.push(ev(at, 'e808', root - 12 + 12, 0.38, 0, 0));
  out.push(ev(at + 3, 'e808', root + 7, 0.3, 0, 0));
  out.push(ev(at, 'kick', 0, 0.3, 0, 0));
  out.push(ev(at + 2, 'snare', 0, 0.28, 0, 0.6));
  trapHats(at, bar, 8, 0.06, 0.15, out);
}

const BAYOU: readonly Chord[] = [
  [47, [59, 62, 66]], // Bm
  [47, [59, 62, 66]], // Bm
  [40, [59, 64, 67]], // Em
  [45, [57, 61, 64]], // A
];
/** Bayou Bounce: brassy stabs, piano hits, punchy 808, claps, hat rolls. 76 bpm, 8 bars. */
function bayouBar(bar: number, out: MusicEvent[]): void {
  const at = bar * 4;
  const [root, ch] = BAYOU[bar % 4] ?? [47, []];
  for (const q of [0, 0.75, 1.5, 2.75, 3.25])
    ch.forEach((m, k) => out.push(ev(at + q, 'stab', m, 0.11, -0.3 + k * 0.3, 0.15)));
  if (bar % 2 === 0) ch.forEach((m) => out.push(ev(at + 3.5, 'piano', m + 12, 0.1, 0.3, 0.3)));
  if (bar < 2) return;
  for (const q of [0, 1.5, 2.25]) {
    out.push(ev(at + q, 'e808', root - 12, 0.4, 0, 0));
    out.push(ev(at + q, 'kick', 0, 0.35, 0, 0));
  }
  out.push(ev(at + 1, 'clap', 0, 0.45, 0, 0.2));
  out.push(ev(at + 3, 'clap', 0, 0.45, 0, 0.2));
  trapHats(at, bar, 16, 0.07, 0.4, out);
}

const CORNER_RIFF: readonly (readonly [number, number])[] = [
  [0, 71],
  [0.5, 74],
  [1, 73],
  [1.5, 71],
  [2.5, 69],
  [3, 71],
  [3.5, 66],
];
const CORNER_ROOTS = [47, 47, 43, 42];
/** Corner Store Club: minor piano riff, string stabs, bouncy kick and 808, hard claps. 92 bpm. */
function cornerBar(bar: number, out: MusicEvent[]): void {
  const at = bar * 4;
  for (const [q, m] of CORNER_RIFF)
    out.push(ev(at + q, 'piano', m + (bar % 4 === 3 && q > 2 ? -2 : 0), 0.18, -0.2, 0.15));
  if (bar % 2 === 0)
    [59, 62, 66].forEach((m, k) => out.push(ev(at + 2, 'stab', m, 0.08, -0.4 + k * 0.4, 0.3)));
  if (bar < 2) return;
  const root = CORNER_ROOTS[bar % 4] ?? 47;
  for (const q of [0, 0.75, 1.5, 2.5, 3.25]) {
    out.push(ev(at + q, 'e808', root - 12, 0.3, 0, 0));
    out.push(ev(at + q, 'kick', 0, 0.35, 0, 0));
  }
  out.push(ev(at + 1, 'clap', 0, 0.5, 0, 0.15));
  out.push(ev(at + 3, 'clap', 0, 0.5, 0, 0.15));
  for (let i = 0; i < 8; i++)
    out.push(ev(at + i / 2, i % 4 === 3 ? 'ohat' : 'hat', 0, 0.08, 0.3, 0.05));
}

// ---- Round-five beats (Parth's picks from the reworks and new takes) ----------------------------
const IN_KEY = new Set([2, 4, 6, 7, 9, 11, 1]);
/** The diatonic third below (three or four semitones, whichever stays in D major). */
const thirdBelow = (m: number): number => (IN_KEY.has((m - 3) % 12) ? m - 3 : m - 4);
/** Two-bar hooks: the notes of this bar (`bar` odd plays the second half). */
function hookBar(hook: readonly (readonly [number, number])[], bar: number): [number, number][] {
  const off = (bar % 2) * 4;
  const r: [number, number][] = [];
  for (const [q, m] of hook) if (q >= off && q < off + 4) r.push([q - off, m]);
  return r;
}

const SUMMER: readonly Chord[] = [
  [38, [50, 57, 62, 66]], // D
  [45, [45, 52, 57, 61]], // A
  [47, [47, 54, 59, 62]], // Bm
  [43, [43, 50, 55, 59]], // G
];
const SUMMER_HOOK: readonly (readonly [number, number])[] = [
  [0, 78],
  [0.5, 81],
  [1, 83],
  [1.5, 81],
  [2, 78],
  [3, 76],
  [3.5, 78],
  [4.5, 74],
  [5, 76],
  [5.5, 78],
  [6, 81],
  [7, 78],
];
/** Summer Static: pop-punk. Overdriven riff hook, palm-muted verse, open-chord chorus. 150 bpm. */
function summerBar(bar: number, out: MusicEvent[]): void {
  const at = bar * 4;
  const [root, ch] = SUMMER[bar % 4] ?? [38, []];
  const chorus = bar >= 8;
  if (bar >= 2 && !chorus)
    for (let i = 0; i < 8; i++)
      for (const [m, pan] of [
        [root + 12, -0.5],
        [root + 19, 0.5],
      ] as const)
        out.push(ev(at + i / 2, 'dirt', m, 0.13, pan, 0.05));
  if (bar < 2 || chorus) {
    for (const q of [0, 1.5, 2.5, 3])
      ch.forEach((m, k) =>
        out.push(ev(at + q + k / 64, 'guitar', m + 12, 0.1, -0.5 + k * 0.33, 0.15)),
      );
    for (const [q, m] of hookBar(SUMMER_HOOK, bar))
      out.push(ev(at + q, 'dirt', m, 0.2, 0.15, 0.25));
  }
  if (bar < 2) return;
  for (let i = 0; i < 8; i++) out.push(ev(at + i / 2, 'bass', root, 0.5, 0, 0));
  for (const q of chorus ? [0, 1, 2, 3] : [0, 1.5, 2.5])
    out.push(ev(at + q, 'kick', 0, 0.45, 0, 0));
  for (const q of [1, 3]) out.push(ev(at + q, 'snare', 0, 0.45, 0, 0.25));
  for (let i = 0; i < 8; i++)
    out.push(ev(at + i / 2, chorus && i % 2 ? 'ohat' : 'hat', 0, i % 2 ? 0.05 : 0.07, 0.3, 0.05));
  if (bar % 4 === 3)
    for (let i = 0; i < 4; i++)
      out.push(ev(at + 3 + i / 4, 'snare', 0, 0.18 + 0.05 * i, -0.3 + i * 0.2, 0.2));
  if (bar === 2 || bar === 8 || bar === 12) out.push(ev(at, 'crash', 0, 0.22, -0.3, 0.3));
}

const NEON: readonly Chord[] = [
  [38, [62, 66, 69, 74]], // D
  [47, [62, 66, 71, 74]], // Bm
  [43, [62, 67, 71, 74]], // G
  [45, [61, 64, 69, 73]], // A
];
const NEON_CALL: readonly (readonly [number, number])[] = [
  [0, 78],
  [0.5, 81],
  [1, 83],
  [1.5, 86],
  [2.5, 83],
  [3, 81],
  [4, 81],
  [4.75, 78],
  [5.5, 76],
  [6, 74],
  [7, 76],
];
const ARP = [0, 1, 2, 3, 2, 1, 2, 3];
/** Neon Diary: 80s synth-pop. Pumping chords, 16th arp, call-and-response lead. 116 bpm. */
function neonBar(bar: number, out: MusicEvent[]): void {
  const at = bar * 4;
  const [root, ch] = NEON[bar % 4] ?? [38, []];
  const chorus = bar >= 12;
  for (let i = 0; i < 16; i++) {
    const m = (ch[ARP[i % 8] ?? 0] ?? root) + 12;
    out.push(ev(at + i / 4, 'stab', m, bar < 4 ? 0.06 : 0.045, i % 2 ? 0.45 : -0.45, 0.15));
  }
  if (bar >= 4)
    for (const q of [0, 1, 2, 3])
      ch.forEach((m, k) =>
        out.push(ev(at + q + 0.125, 'pad', m, chorus ? 0.07 : 0.05, -0.6 + k * 0.4, 0.25)),
      );
  if (chorus || bar < 2)
    for (const [q, m] of hookBar(NEON_CALL, bar)) {
      out.push(ev(at + q, 'synth', m, bar < 2 ? 0.1 : 0.15, 0.1, 0.35));
      out.push(ev(at + q, 'bell', m + 12, 0.07, -0.1, 0.35));
    }
  if (bar < 2) return;
  for (let i = 0; i < 8; i++)
    out.push(ev(at + i / 2, 'sub', root + (chorus && i % 2 ? 12 : 0), 0.24, 0, 0));
  if (bar < 4) return;
  for (let q = 0; q < 4; q++) out.push(ev(at + q, 'kick', 0, 0.45, 0, 0));
  for (const q of [1, 3]) {
    out.push(ev(at + q, 'clap', 0, 0.38, 0, 0.55));
    out.push(ev(at + q, 'snare', 0, 0.25, 0, 0.6));
  }
  for (let i = 0; i < 8; i++)
    out.push(ev(at + i / 2 + 0.25, chorus && i % 2 ? 'ohat' : 'hat', 0, 0.06, 0.35, 0.05));
  if (bar === 11)
    for (let i = 0; i < 16; i++) out.push(ev(at + i / 4, 'snare', 0, 0.08 + i * 0.015, 0, 0.3));
  if (bar === 4 || bar === 12) out.push(ev(at, 'crash', 0, 0.22, 0, 0.4));
}

const SUNSET: readonly Chord[] = [
  [47, [59, 62, 66, 69, 73]], // Bm9
  [40, [55, 59, 62, 66, 69]], // Em9
];
const FUNK_SW = 1 / 32;
const SLAP: readonly (readonly [number, number, number])[] = [
  [0, 0, 0.62],
  [0.5, 12, 0.5],
  [0.75, 0, 0.55],
  [1.5, 10, 0.5],
  [1.75, 12, 0.5],
  [2.5, 7, 0.55],
  [3, 5, 0.5],
  [3.25, 7, 0.5],
  [3.5, 12, 0.5],
];
const HORNS: readonly (readonly [number, number])[] = [
  [0, 78],
  [0.5, 81],
  [0.75, 83],
  [1.5, 81],
  [2, 78],
  [3, 76],
  [3.5, 74],
];
const CLAV_STEPS = [0, 3, 6, 8, 10, 13, 14];
/** Sunset Funk: jazz-funk. Slap bass, horn hook, clav, ghost notes. 100 bpm, 8 bars. */
function sunsetBar(bar: number, out: MusicEvent[]): void {
  const at = bar * 4;
  const [root, ch] = SUNSET[(bar >> 1) % 2] ?? [47, []];
  const sw = (q: number): number => q + ((q * 4) % 2 === 1 ? FUNK_SW : 0);
  for (const [q, iv, g] of SLAP) out.push(ev(at + sw(q), 'bass', root + iv - 12, g, 0, 0));
  for (const i of CLAV_STEPS)
    ch.slice(1, 4).forEach((m, k) =>
      out.push(ev(at + sw(i / 4), 'stab', m, 0.035, 0.35 + k * 0.05, 0.1)),
    );
  for (const q of [1.75, 3.5])
    ch.slice(1).forEach((m) => out.push(ev(at + sw(q), 'epiano', m, 0.06, -0.3, 0.25)));
  if (bar % 2 === 0 && bar >= 2)
    for (const [q, m] of HORNS) {
      out.push(ev(at + sw(q), 'brass', m, 0.12, 0.1, 0.3));
      out.push(ev(at + sw(q), 'brass', thirdBelow(m), 0.08, -0.3, 0.3));
      out.push(ev(at + sw(q), 'brass', m - 12, 0.07, 0.35, 0.3));
    }
  for (const q of [0, 0.75, 2.5]) out.push(ev(at + sw(q), 'kick', 0, 0.45, 0, 0));
  for (const q of [1, 3]) out.push(ev(at + q, 'snare', 0, 0.46, 0, 0.15));
  for (const q of [0.5, 1.75, 2.25, 3.75]) out.push(ev(at + sw(q), 'snare', 0, 0.08, 0, 0));
  for (let i = 0; i < 16; i++) {
    const open = i === 14 && bar % 2 === 1;
    out.push(
      ev(
        at + sw(i / 4),
        open ? 'ohat' : 'hat',
        0,
        0.05 * (i % 4 === 0 ? 1.4 : i % 2 ? 0.6 : 1),
        0.35,
        0.05,
      ),
    );
  }
  if (bar % 4 === 3)
    for (let i = 0; i < 6; i++)
      out.push(ev(at + 2.5 + i / 4, 'snare', 0, 0.24, 0.4 - i * 0.15, 0.15));
  if (bar === 0 || bar === 4) out.push(ev(at, 'crash', 0, 0.18, 0.3, 0.3));
}

const ISLAND: readonly Chord[] = [
  [47, [62, 66, 69]], // Bm
  [43, [62, 67, 71]], // G
  [50, [62, 66, 69]], // D
  [45, [61, 64, 69]], // A
];
const ISLAND_HOOK: readonly (readonly [number, number])[] = [
  [0, 78],
  [0.75, 81],
  [1.5, 78],
  [2, 76],
  [2.75, 74],
  [3.25, 76],
  [4, 78],
  [4.75, 83],
  [5.5, 81],
  [6, 78],
  [6.75, 76],
  [7.5, 74],
];
/** Island Hours: dancehall-pop. Dembow drums, marimba hook, offbeat skanks. 104 bpm. */
function islandBar(bar: number, out: MusicEvent[]): void {
  const at = bar * 4;
  const [root, ch] = ISLAND[bar % 4] ?? [47, []];
  for (const q of [0.5, 1.5, 2.5, 3.5])
    ch.forEach((m, k) => out.push(ev(at + q, 'epiano', m, 0.07, -0.25 + k * 0.25, 0.25)));
  ch.forEach((m, k) => out.push(ev(at + k / 64, 'epiano', m - 12, 0.05, -0.5 + k * 0.5, 0.5)));
  for (const [q, m] of hookBar(ISLAND_HOOK, bar)) out.push(ev(at + q, 'marimba', m, 0.3, 0.2, 0.3));
  if (bar >= 8 && bar % 2 === 1) {
    out.push(ev(at + 3, 'vox', 81, 0.2, -0.3, 0.45));
    out.push(ev(at + 3.5, 'vox', 78, 0.2, -0.3, 0.45));
  }
  if (bar < 2) {
    out.push(ev(at, 'kick', 0, 0.3, 0, 0));
    return;
  }
  for (const q of [0, 0.75, 1.5, 2, 2.75, 3.5]) out.push(ev(at + q, 'sub', root - 12, 0.3, 0, 0));
  for (const q of [0, 1, 2, 3]) out.push(ev(at + q, 'kick', 0, 0.4, 0, 0));
  for (const q of [0.75, 1.5, 2.75, 3.5]) out.push(ev(at + q, 'snare', 0, 0.3, 0, 0.2));
  for (const q of [1, 3]) out.push(ev(at + q, 'rim', 0, 0.22, -0.3, 0.2));
  for (let i = 0; i < 16; i++)
    out.push(ev(at + i / 4, 'shaker', 0, i % 2 ? 0.03 : 0.05, 0.4, 0.05));
  if (bar === 2 || bar === 10) out.push(ev(at, 'crash', 0, 0.14, 0, 0.4));
}

const ROOFTOP: readonly Chord[] = [
  [38, [62, 66, 69, 73]], // Dmaj7
  [47, [62, 66, 69, 71]], // Bm7
  [43, [62, 66, 67, 71]], // Gmaj7
  [45, [61, 64, 69, 71]], // A6
];
const ROOF_HOOK: readonly (readonly [number, number])[] = [
  [0, 81],
  [0.5, 85],
  [1, 86],
  [1.75, 85],
  [2.5, 81],
  [3, 78],
  [4, 81],
  [4.5, 85],
  [5, 88],
  [5.75, 86],
  [6.5, 85],
  [7, 81],
];
/** Rooftop Bounce: club bounce. Galloping kick, "hey" chops, glossy stabs, bell hook. 140 bpm. */
function rooftopBar(bar: number, out: MusicEvent[]): void {
  const at = bar * 4;
  const [root, ch] = ROOFTOP[bar % 4] ?? [38, []];
  const drop = bar >= 4;
  for (const q of [0, 0.75, 1.5, 2.5, 3.25])
    ch.forEach((m, k) =>
      out.push(ev(at + q, 'stab', m, drop ? 0.06 : 0.05, -0.45 + k * 0.3, 0.25)),
    );
  if (bar >= 2)
    for (const [q, m] of hookBar(ROOF_HOOK, bar)) out.push(ev(at + q, 'bell', m, 0.18, 0.15, 0.35));
  if (!drop) {
    out.push(ev(at, 'kick', 0, 0.3, 0, 0));
    if (bar === 3)
      for (let i = 0; i < 16; i++) out.push(ev(at + i / 4, 'clap', 0, 0.08 + i * 0.015, 0, 0.25));
    return;
  }
  const low = root >= 45 ? root - 12 : root;
  for (const q of [0, 1, 2, 2.5, 2.75, 3.5]) {
    out.push(ev(at + q, 'kick', 0, 0.42, 0, 0));
    out.push(ev(at + q, 'e808', low, 0.32, 0, 0));
  }
  for (const q of [1, 3]) out.push(ev(at + q, 'clap', 0, 0.42, 0, 0.25));
  for (const q of [1.5, 3.75]) out.push(ev(at + q, 'hey', 66, 0.3, q > 2 ? 0.35 : -0.35, 0.2));
  for (let i = 0; i < 8; i++)
    out.push(ev(at + i / 2 + 0.25, i % 2 ? 'ohat' : 'hat', 0, 0.05, 0.35, 0.05));
  if (bar === 4 || bar === 12) out.push(ev(at, 'crash', 0, 0.18, 0, 0.35));
}

function barEvents(id: TrackId, bar: number, intensity: 0 | 1, out: MusicEvent[]): void {
  switch (id) {
    case 'orbit':
      orbitBar(bar, out);
      return;
    case 'pulse':
      pulseBar(bar, intensity, out);
      return;
    case 'glowup':
      glowBar(bar, out);
      return;
    case 'lavalamp':
      lavaBar(bar, out);
      return;
    case 'bayou':
      bayouBar(bar, out);
      return;
    case 'corner':
      cornerBar(bar, out);
      return;
    case 'summer':
      summerBar(bar, out);
      return;
    case 'neon':
      neonBar(bar, out);
      return;
    case 'sunset':
      sunsetBar(bar, out);
      return;
    case 'island':
      islandBar(bar, out);
      return;
    case 'rooftop':
      rooftopBar(bar, out);
      return;
  }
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
  e808: [35, 45],
  guitar: [71, 83],
  piano: [59, 71],
  stab: [59, 71],
  synth: [71, 83],
  clap: [0],
  snare: [0],
  ohat: [0],
  dirt: [57, 69, 81],
  bass: [35, 47],
  marimba: [74, 86],
  vox: [66, 78],
  hey: [66],
  brass: [62, 74],
  rim: [0],
  shaker: [0],
  crash: [0],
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
    case 'e808':
      return bass808(f, rate, 1.2, 0.7);
    case 'guitar':
      return pluck(f, rate, { dur: 1, damp: 0.3, bright: 0.6 });
    case 'piano':
      return mix(
        epiano(f, rate, 1.2, 0.7),
        bell(f * 2, rate, { dur: 0.6, ratio: 1, index: 0.6, decay: 0.4 }),
        0.35,
        0,
        rate,
      );
    case 'stab':
      return stab(f, rate, 0.4, 0.06, 3500);
    case 'synth':
      return sweep(f, f, rate, { dur: 0.6, wave: 'tri', cutoff: 2500, vib: 0.012, vibHz: 5.5 });
    case 'clap':
      return clap(rate);
    case 'snare':
      return snare(rate);
    case 'ohat':
      return noiseHit(rate, { type: 'hp', f: 8500, decay: 0.12, dur: 0.3, seed: 13 });
    case 'dirt':
      return dirt(f, rate, 0.55);
    case 'bass':
      return pluck(f, rate, { dur: 0.6, damp: 0.6, bright: 0.6 });
    case 'marimba':
      return marimba(f, rate, 0.7, 0.3);
    case 'vox':
      return vox(f, rate, 'oh', 0.4);
    case 'hey':
      return vox(f, rate, 'ee', 0.16);
    case 'brass':
      return stab(f, rate, 0.45, 0.22, 2600);
    case 'rim':
      return noiseHit(rate, { type: 'bp', f: 3400, q: 2.2, decay: 0.025, dur: 0.1, seed: 14 });
    case 'shaker':
      return noiseHit(rate, { type: 'hp', f: 6500, decay: 0.02, dur: 0.07, seed: 15 });
    case 'crash':
      return noiseHit(rate, { type: 'hp', f: 5000, decay: 0.6, dur: 1.4, seed: 16 });
  }
}

/** Render instruments (default: all) at every root, keyed `inst:root`, normalized to a 0.9 peak. */
export function renderBank(
  rate: number,
  insts: readonly InstrumentId[] = INSTRUMENT_IDS,
): Map<string, Float32Array> {
  const bank = new Map<string, Float32Array>();
  for (const inst of insts)
    for (const root of BANK_ROOTS[inst])
      bank.set(`${inst}:${root}`, normalize(renderInstrument(inst, root, rate)));
  return bank;
}

/** Memory the bank takes as 16-bit samples (the GDD §14 640 KB budget). */
export function bankBytes(rate: number, insts: readonly InstrumentId[] = INSTRUMENT_IDS): number {
  let n = 0;
  for (const a of renderBank(rate, insts).values()) n += a.length;
  return n * 2;
}

/** The bank key and playback rate for a note. */
export function bankVoice(inst: InstrumentId, midi: number): { key: string; rate: number } {
  const roots = BANK_ROOTS[inst];
  let root = roots[0] ?? 0;
  for (const r of roots) if (Math.abs(r - midi) < Math.abs(root - midi)) root = r;
  return { key: `${inst}:${root}`, rate: midi === 0 ? 1 : Math.pow(2, (midi - root) / 12) };
}
