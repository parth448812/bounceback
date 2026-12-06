// Sound effects synthesized at load (GDD §14): jsfxr-style parameter sets rendered into PCM once,
// so the app ships no audio files. Pure and deterministic (seeded noise), unit-tested by SFX-01.
import type { SfxId } from './types';

export type Wave = 'square' | 'triangle' | 'sine' | 'saw' | 'noise';

export interface SfxDef {
  wave: Wave;
  /** Start and end frequency in Hz (exponential slide). */
  f0: number;
  f1: number;
  attack: number;
  sustain: number;
  decay: number;
  volume: number;
  /** Square duty cycle (0..1). */
  duty?: number;
  /** After `arpAt` seconds the frequency is multiplied by `arp` (coin-style jump). */
  arp?: number;
  arpAt?: number;
  /** Vibrato depth (fraction of frequency) and rate in Hz. */
  vib?: number;
  vibHz?: number;
  /** One-pole low-pass amount 0..1 (1 = off). */
  lp?: number;
}

export const SFX_RATE = 22050;

export const SFX: Readonly<Record<SfxId, SfxDef>> = {
  hit: {
    wave: 'triangle',
    f0: 880,
    f1: 660,
    attack: 0.002,
    sustain: 0.01,
    decay: 0.04,
    volume: 0.35,
  },
  pop: {
    wave: 'square',
    f0: 520,
    f1: 1400,
    attack: 0.002,
    sustain: 0.02,
    decay: 0.07,
    volume: 0.3,
    duty: 0.35,
    lp: 0.5,
  },
  boing: {
    wave: 'sine',
    f0: 180,
    f1: 420,
    attack: 0.004,
    sustain: 0.05,
    decay: 0.16,
    volume: 0.6,
    vib: 0.08,
    vibHz: 22,
  },
  ring: {
    wave: 'triangle',
    f0: 990,
    f1: 1320,
    attack: 0.004,
    sustain: 0.06,
    decay: 0.2,
    volume: 0.45,
    arp: 1.5,
    arpAt: 0.06,
  },
  coin: {
    wave: 'square',
    f0: 988,
    f1: 988,
    attack: 0.002,
    sustain: 0.05,
    decay: 0.22,
    volume: 0.25,
    duty: 0.5,
    arp: 1.335,
    arpAt: 0.06,
    lp: 0.6,
  },
  laser: {
    wave: 'saw',
    f0: 1600,
    f1: 220,
    attack: 0.002,
    sustain: 0.08,
    decay: 0.16,
    volume: 0.28,
    lp: 0.55,
  },
  boom: {
    wave: 'noise',
    f0: 900,
    f1: 60,
    attack: 0.003,
    sustain: 0.1,
    decay: 0.42,
    volume: 0.7,
    lp: 0.25,
  },
  boost: {
    wave: 'square',
    f0: 330,
    f1: 990,
    attack: 0.004,
    sustain: 0.06,
    decay: 0.12,
    volume: 0.22,
    duty: 0.25,
    lp: 0.5,
  },
  split: {
    wave: 'triangle',
    f0: 1200,
    f1: 1800,
    attack: 0.002,
    sustain: 0.02,
    decay: 0.08,
    volume: 0.35,
    arp: 1.25,
    arpAt: 0.03,
  },
  portal: {
    wave: 'sine',
    f0: 300,
    f1: 1200,
    attack: 0.01,
    sustain: 0.06,
    decay: 0.12,
    volume: 0.45,
    vib: 0.15,
    vibHz: 30,
  },
  core: {
    wave: 'square',
    f0: 523,
    f1: 523,
    attack: 0.005,
    sustain: 0.28,
    decay: 0.45,
    volume: 0.25,
    duty: 0.4,
    arp: 1.498,
    arpAt: 0.12,
    vib: 0.02,
    vibHz: 6,
    lp: 0.45,
  },
  ability: {
    wave: 'saw',
    f0: 200,
    f1: 900,
    attack: 0.01,
    sustain: 0.12,
    decay: 0.3,
    volume: 0.3,
    vib: 0.05,
    vibHz: 12,
    lp: 0.4,
  },
};

export const SFX_IDS = Object.keys(SFX) as readonly SfxId[];

/** Fade (seconds) at both ends so a buffer never starts or stops on a click. */
const EDGE = 0.002;

/** Render one sound into mono PCM in [-1, 1]. Same input → same samples. */
export function renderSfx(d: SfxDef, rate: number): Float32Array {
  const dur = d.attack + d.sustain + d.decay;
  const n = Math.max(1, Math.round(dur * rate));
  const out = new Float32Array(n);
  let phase = 0;
  let seed = 0x9e3779b9;
  let noise = 0;
  let lpState = 0;
  const lp = d.lp ?? 1;
  const duty = d.duty ?? 0.5;
  const edge = Math.max(1, Math.round(EDGE * rate));
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const k = t / dur;
    let f = d.f0 * Math.pow(d.f1 / d.f0, k);
    if (d.arp !== undefined && d.arpAt !== undefined && t >= d.arpAt) f *= d.arp;
    if (d.vib) f *= 1 + d.vib * Math.sin(2 * Math.PI * (d.vibHz ?? 6) * t);
    const prev = phase;
    phase = (phase + f / rate) % 1;
    let s: number;
    switch (d.wave) {
      case 'square':
        s = phase < duty ? 1 : -1;
        break;
      case 'triangle':
        s = 1 - 4 * Math.abs(phase - 0.5);
        break;
      case 'sine':
        s = Math.sin(2 * Math.PI * phase);
        break;
      case 'saw':
        s = 2 * phase - 1;
        break;
      case 'noise':
        // New random value each period wrap, so the pitch slide colors the noise.
        if (phase < prev || i === 0) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          noise = (seed / 0xffffffff) * 2 - 1;
        }
        s = noise;
        break;
    }
    lpState += lp * (s - lpState);
    let env: number;
    if (t < d.attack) env = t / d.attack;
    else if (t < d.attack + d.sustain) env = 1;
    else env = Math.max(0, 1 - (t - d.attack - d.sustain) / d.decay);
    const fade = Math.min(1, i / edge, (n - 1 - i) / edge);
    out[i] = Math.max(-1, Math.min(1, lpState * env * d.volume * fade));
  }
  return out;
}

/** Memory the rendered set takes as 16-bit samples (the GDD §14 150 KB budget). */
export function sfxBytes(rate = SFX_RATE): number {
  let n = 0;
  for (const id of SFX_IDS) {
    const d = SFX[id];
    n += Math.max(1, Math.round((d.attack + d.sustain + d.decay) * rate));
  }
  return n * 2;
}
