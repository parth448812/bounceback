// Theme sound packs and cues (GDD §14). A pack renders 10 voices; every cue is a short list of
// voice notes, so the ring chime, the Core's Bounce-back logo and the startup arpeggio are all
// played from the same few buffers, pitched by playback rate. Everything is in D major.
import {
  bell,
  edgeFade,
  kick,
  marimba,
  midiHz,
  mix,
  noiseHit,
  normalize,
  pluck,
  stab,
  sub,
  sweep,
  whoosh,
} from './instruments';
import type { CueId, SoundPackId } from './types';

export type { CueId, SoundPackId };

/** Sample rate every pack and the music bank render at; Web Audio resamples on playback. */
export const AUDIO_RATE = 22050;

export const PACK_IDS: readonly SoundPackId[] = ['glass', 'wood', 'paper', 'retro'];

export type VoiceId =
  'note' | 'noteHi' | 'pop' | 'sub' | 'boing' | 'laser' | 'boom' | 'boost' | 'whoosh' | 'ability';
export const VOICE_IDS: readonly VoiceId[] = [
  'note',
  'noteHi',
  'pop',
  'sub',
  'boing',
  'laser',
  'boom',
  'boost',
  'whoosh',
  'ability',
];
/** Voices that carry a pitch; each is rendered at its root MIDI note. */
export const PITCHED_VOICES: readonly VoiceId[] = ['note', 'noteHi', 'pop', 'sub'];
export const VOICE_ROOT: Readonly<Record<'note' | 'noteHi' | 'pop' | 'sub', number>> = {
  note: 74, // D5
  noteHi: 86, // D6
  pop: 62, // D4
  sub: 38, // D2
};

export interface CueNote {
  /** Seconds after the cue starts. */
  at: number;
  voice: VoiceId;
  /** Pitched voices only: the MIDI note (before the caller's semitone shift). */
  midi?: number;
  gain: number;
  pan: number;
  /** Reverb send 0..1 (scaled by the pack's room). */
  send: number;
}

const n = (at: number, voice: VoiceId, gain: number, o: Partial<CueNote> = {}): CueNote => ({
  at,
  voice,
  gain,
  pan: 0,
  send: 0.3,
  ...o,
});
const notes = (
  midis: readonly number[],
  gap: number,
  gain: number,
  o: Partial<CueNote> = {},
): CueNote[] =>
  midis.map((m, i) =>
    n(i * gap, 'note', gain, {
      midi: m,
      pan: midis.length > 1 ? -0.3 + (0.6 * i) / (midis.length - 1) : 0,
      ...o,
    }),
  );

/** Bounce-back: a ball settling (bounces closer together, climbing), landing on a D chord. */
const BOUNCE_AT = [0, 0.2, 0.34, 0.44, 0.515, 0.57];
const BOUNCE_MIDI = [74, 81, 78, 86, 83, 90];
const CHORD_AT = 0.66;

export const CUES: Readonly<Record<CueId, readonly CueNote[]>> = {
  hit: [n(0, 'note', 0.5, { midi: 74 })],
  pop: [n(0, 'pop', 0.55, { midi: 62 })],
  boing: [n(0, 'boing', 0.45, { send: 0.2 })],
  ring: notes([86, 90, 93], 0.045, 0.38),
  coin: [
    n(0, 'note', 0.38, { midi: 93, pan: -0.2 }),
    n(0.06, 'note', 0.42, { midi: 98, pan: 0.2 }),
  ],
  laser: [n(0, 'laser', 0.32, { send: 0.2 })],
  boom: [n(0, 'boom', 0.7, { send: 0.25 })],
  boost: [n(0, 'boost', 0.32)],
  split: notes([93, 97, 100], 0.03, 0.26),
  portal: [n(0, 'whoosh', 0.4, { send: 0.4 }), n(0.08, 'note', 0.3, { midi: 93, send: 0.5 })],
  core: [
    ...BOUNCE_MIDI.map((m, i) =>
      n(BOUNCE_AT[i] ?? 0, 'note', 0.55 - i * 0.04, {
        midi: m,
        pan: i % 2 ? 0.35 : -0.35,
        send: 0.45,
      }),
    ),
    ...[86, 90, 93, 98].map((m, i) =>
      n(CHORD_AT + i * 0.012, 'note', 0.3, { midi: m, pan: -0.45 + i * 0.3, send: 0.55 }),
    ),
    n(CHORD_AT, 'sub', 0.45, { midi: 38, send: 0 }),
  ],
  ability: [n(0, 'ability', 0.45, { send: 0.35 }), n(0.25, 'note', 0.3, { midi: 86, send: 0.5 })],
  // The dreamy chain (D F# A C# E) rising once over a soft low D, when audio starts on Home.
  startup: [
    ...notes([74, 78, 81, 85, 88], 0.09, 0.4, { send: 0.55 }),
    n(0.5, 'note', 0.28, { midi: 86, send: 0.6 }),
    n(0, 'sub', 0.35, { midi: 50, send: 0.1 }),
  ],
};
export const CUE_IDS = Object.keys(CUES) as readonly CueId[];

/** Room per pack: reverb and echo amounts, and the echo time. */
export const PACK_ROOM: Readonly<
  Record<SoundPackId, { reverb: number; echo: number; echoS: number }>
> = {
  glass: { reverb: 1, echo: 0.2, echoS: 0.33 },
  wood: { reverb: 0.45, echo: 0, echoS: 0.3 },
  paper: { reverb: 0.55, echo: 0, echoS: 0.3 },
  retro: { reverb: 0.7, echo: 0.45, echoS: 0.25 },
};

function crumple(rate: number, seed: number): Float32Array {
  let out: Float32Array = new Float32Array(Math.ceil(0.22 * rate));
  const r = (k: number) => (Math.imul(seed + k, 2654435761) >>> 0) / 4294967296;
  for (let k = 0; k < 6; k++) {
    const c = noiseHit(rate, {
      type: 'bp',
      f: 2000 + r(k) * 4000,
      q: 2.5,
      decay: 0.006 + r(k + 9) * 0.01,
      dur: 0.05,
      seed: seed + k,
    });
    out = mix(out, c, 0.5 + r(k + 3), r(k + 5) * 0.16, rate);
  }
  return edgeFade(out, rate);
}

type Render = (rate: number) => Float32Array;
interface PackRecipe {
  note: (f: number, rate: number, hi: boolean) => Float32Array;
  pop: (f: number, rate: number) => Float32Array;
  boing: Render;
  laser: Render;
  boom: Render;
  boost: Render;
  whoosh: Render;
  ability: Render;
}

const RECIPES: Readonly<Record<SoundPackId, PackRecipe>> = {
  glass: {
    note: (f, r, hi) => bell(f, r, { dur: hi ? 0.5 : 0.6, decay: hi ? 0.22 : 0.3 }),
    pop: (f, r) =>
      mix(
        bell(f, r, { dur: 0.8, ratio: 1.41, index: 4, idxDecay: 0.05, decay: 0.42 }),
        bell(f * 2, r, { dur: 0.5, index: 1, decay: 0.22 }),
        0.5,
        0,
        r,
      ),
    boing: (r) => sweep(180, 440, r, { dur: 0.3, vib: 0.07, vibHz: 18, cutoff: 3000 }),
    laser: (r) => sweep(2400, 300, r, { dur: 0.25, wave: 'tri', cutoff: 6000 }),
    boom: (r) =>
      mix(
        noiseHit(r, { type: 'lp', f: 600, q: 0.8, decay: 0.2, dur: 0.7 }),
        kick(r, 90, 38, 0.3),
        0.9,
        0,
        r,
      ),
    boost: (r) =>
      sweep(300, 1200, r, { dur: 0.25, wave: 'tri', cutoff: 5000, vib: 0.03, vibHz: 30 }),
    whoosh: (r) => whoosh(r, { dur: 0.4, f0: 600, f1: 6000, q: 4 }),
    ability: (r) => whoosh(r, { dur: 0.6, f0: 300, f1: 7000, q: 3 }),
  },
  wood: {
    note: (f, r, hi) => marimba(f, r, hi ? 0.5 : 0.6, hi ? 0.18 : 0.24),
    pop: (f, r) =>
      mix(
        marimba(f, r, 0.8, 0.35),
        noiseHit(r, { type: 'bp', f: 1800, q: 1.5, decay: 0.02, dur: 0.1 }),
        0.6,
        0,
        r,
      ),
    boing: (r) => sweep(150, 330, r, { dur: 0.3, vib: 0.1, vibHz: 14, cutoff: 1500 }),
    laser: (r) => sweep(1500, 250, r, { dur: 0.22, cutoff: 3000 }),
    boom: (r) =>
      mix(
        noiseHit(r, { type: 'lp', f: 400, q: 0.7, decay: 0.12, dur: 0.6 }),
        kick(r, 110, 50, 0.25),
        1,
        0,
        r,
      ),
    boost: (r) => sweep(250, 800, r, { dur: 0.22, wave: 'tri', cutoff: 2500 }),
    whoosh: (r) => whoosh(r, { dur: 0.35, f0: 400, f1: 3000, q: 2 }),
    ability: (r) => whoosh(r, { dur: 0.5, f0: 200, f1: 3000, q: 2 }),
  },
  paper: {
    note: (f, r, hi) =>
      pluck(f, r, { dur: hi ? 0.45 : 0.55, damp: 0.9, bright: 0.35, noise: 0.55 }),
    pop: (f, r) =>
      mix(
        pluck(f, r, { dur: 0.7, damp: 0.8, bright: 0.5, noise: 0.6 }),
        crumple(r, Math.round(f)),
        0.35,
        0,
        r,
      ),
    boing: (r) =>
      mix(
        sweep(160, 360, r, { dur: 0.28, wave: 'tri', vib: 0.06, vibHz: 12, cutoff: 1200 }),
        crumple(r, 8),
        0.15,
        0,
        r,
      ),
    laser: (r) => whoosh(r, { dur: 0.18, f0: 6000, f1: 1500, q: 3 }),
    boom: (r) =>
      mix(
        noiseHit(r, { type: 'lp', f: 900, q: 0.7, decay: 0.08, dur: 0.5 }),
        crumple(r, 21),
        0.8,
        0,
        r,
      ),
    boost: (r) => whoosh(r, { dur: 0.22, f0: 500, f1: 3500, q: 2 }),
    whoosh: (r) => whoosh(r, { dur: 0.4, f0: 800, f1: 3000, q: 1 }),
    ability: (r) => whoosh(r, { dur: 0.55, f0: 300, f1: 4000, q: 1.5 }),
  },
  retro: {
    note: (f, r, hi) => stab(f, r, hi ? 0.35 : 0.4, hi ? 0.08 : 0.1, 6000),
    pop: (f, r) => mix(stab(f, r, 0.6, 0.14, 7000), stab(f / 2, r, 0.4, 0.12, 4000), 0.6, 0, r),
    boing: (r) =>
      sweep(110, 330, r, { dur: 0.3, wave: 'square', cutoff: 1800, vib: 0.04, vibHz: 20 }),
    laser: (r) => sweep(3000, 200, r, { dur: 0.28, wave: 'square', cutoff: 7000 }),
    boom: (r) =>
      mix(
        noiseHit(r, { type: 'lp', f: 2500, q: 0.7, decay: 0.12, dur: 0.7 }),
        kick(r, 150, 40, 0.3),
        1.2,
        0,
        r,
      ),
    boost: (r) => sweep(200, 1600, r, { dur: 0.25, wave: 'saw', cutoff: 4000 }),
    whoosh: (r) =>
      sweep(400, 1600, r, { dur: 0.35, wave: 'saw', cutoff: 2500, vib: 0.2, vibHz: 25 }),
    ability: (r) =>
      mix(
        sweep(100, 800, r, { dur: 0.6, wave: 'saw', cutoff: 2500 }),
        whoosh(r, { dur: 0.6, f0: 500, f1: 8000, q: 3 }),
        0.5,
        0,
        r,
      ),
  },
};

/** Render a pack's 10 voices (mono, normalized to a 0.9 peak). Pure: same input, same samples. */
export function renderPack(id: SoundPackId, rate: number): Record<VoiceId, Float32Array> {
  const p = RECIPES[id];
  const fin = (a: Float32Array) => edgeFade(normalize(a), rate);
  return {
    note: fin(p.note(midiHz(VOICE_ROOT.note), rate, false)),
    noteHi: fin(p.note(midiHz(VOICE_ROOT.noteHi), rate, true)),
    pop: fin(p.pop(midiHz(VOICE_ROOT.pop), rate)),
    sub: fin(sub(midiHz(VOICE_ROOT.sub), rate, 0.9, 0.45)),
    boing: fin(p.boing(rate)),
    laser: fin(p.laser(rate)),
    boom: fin(p.boom(rate)),
    boost: fin(p.boost(rate)),
    whoosh: fin(p.whoosh(rate)),
    ability: fin(p.ability(rate)),
  };
}

/** Memory a rendered pack takes as 16-bit samples (the GDD §14 256 KB budget). */
export function packBytes(id: SoundPackId, rate = AUDIO_RATE): number {
  let total = 0;
  for (const a of Object.values(renderPack(id, rate))) total += a.length;
  return total * 2;
}

/**
 * Which rendered voice plays a pitched note, and its playback rate. The note family uses the
 * nearer of D5 and D6, so a chain note is never shifted more than about an octave.
 */
export function voiceFor(
  voice: VoiceId,
  midi: number | undefined,
): { voice: VoiceId; rate: number } {
  if (midi === undefined) return { voice, rate: 1 };
  let v = voice;
  if (voice === 'note' || voice === 'noteHi') v = midi >= 80 ? 'noteHi' : 'note';
  const root = v === 'note' || v === 'noteHi' || v === 'pop' || v === 'sub' ? VOICE_ROOT[v] : midi;
  return { voice: v, rate: Math.pow(2, (midi - root) / 12) };
}
