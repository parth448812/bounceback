// Synth voices for sound packs and music (GDD §14): pure functions that render one mono note into
// PCM at a given sample rate. Seeded noise only, so the same call gives the same samples (SFX-01,
// MUS-01). Recipes match the 2026-12-10 auditions (project files `sound-samples/src`).

const TAU = Math.PI * 2;

export function midiHz(n: number): number {
  return 440 * Math.pow(2, (n - 69) / 12);
}

/** LCG in [0, 1), seeded. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function blep(t: number, dt: number): number {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

/** RBJ biquad (low-pass, high-pass or constant-peak band-pass). */
export class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  constructor(private readonly rate: number) {}
  set(type: 'lp' | 'hp' | 'bp', f: number, q: number): this {
    const fc = Math.min(Math.max(f, 20), this.rate * 0.45);
    const w = (TAU * fc) / this.rate;
    const cs = Math.cos(w);
    const al = Math.sin(w) / (2 * q);
    let b0: number;
    let b1: number;
    let b2: number;
    if (type === 'lp') {
      b0 = (1 - cs) / 2;
      b1 = 1 - cs;
      b2 = b0;
    } else if (type === 'hp') {
      b0 = (1 + cs) / 2;
      b1 = -(1 + cs);
      b2 = b0;
    } else {
      b0 = al;
      b1 = 0;
      b2 = -al;
    }
    const a0 = 1 + al;
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = (-2 * cs) / a0;
    this.a2 = (1 - al) / a0;
    return this;
  }
  run(x: number): number {
    const y =
      this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** Short linear attack, exponential decay. */
export function envAD(t: number, a: number, d: number): number {
  return t < a ? t / a : Math.exp(-(t - a) / d);
}

function alloc(sec: number, rate: number): Float32Array {
  return new Float32Array(Math.max(1, Math.ceil(sec * rate)));
}

/** Fade the first and last ~3 ms so a buffer never starts or stops on a click. */
export function edgeFade(o: Float32Array, rate: number): Float32Array {
  const n = Math.min(Math.round(0.003 * rate), o.length >> 1);
  for (let i = 0; i < n; i++) {
    const g = i / n;
    o[i] = (o[i] ?? 0) * g;
    const j = o.length - 1 - i;
    o[j] = (o[j] ?? 0) * g;
  }
  return o;
}

/** Scale so the peak is `peak` (a silent buffer stays silent). */
export function normalize(o: Float32Array, peak = 0.9): Float32Array {
  let m = 0;
  for (const v of o) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < o.length; i++) o[i] = ((o[i] ?? 0) / m) * peak;
  return o;
}

/** Sum `b` into a copy of `a` (the longer length), `b` scaled by g and delayed by `at` seconds. */
export function mix(a: Float32Array, b: Float32Array, g = 1, at = 0, rate = 22050): Float32Array {
  const off = Math.round(at * rate);
  const o = new Float32Array(Math.max(a.length, b.length + off));
  o.set(a);
  for (let i = 0; i < b.length; i++) o[i + off] = (o[i + off] ?? 0) + (b[i] ?? 0) * g;
  return o;
}

export interface BellOpts {
  dur?: number;
  ratio?: number;
  index?: number;
  idxDecay?: number;
  decay?: number;
}
/** FM bell / glass: modulator at f·ratio, index decaying. */
export function bell(f: number, rate: number, o: BellOpts = {}): Float32Array {
  const { dur = 0.6, ratio = 3.5, index = 2.4, idxDecay = 0.08, decay = 0.3 } = o;
  const out = alloc(dur, rate);
  let pc = 0;
  let pm = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    pm += (f * ratio) / rate;
    pc += f / rate;
    const mod = Math.sin(TAU * pm) * index * Math.exp(-t / idxDecay);
    out[i] = Math.sin(TAU * pc + mod) * envAD(t, 0.002, decay);
  }
  return edgeFade(out, rate);
}

/** Marimba bar: fundamental with 4× and 9.9× partials and a mallet click. */
export function marimba(f: number, rate: number, dur = 0.6, decay = 0.26): Float32Array {
  const out = alloc(dur, rate);
  const r = seeded(Math.round(f));
  const bp = new Biquad(rate).set('bp', Math.min(f * 6, 9000), 1.2);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    let s = Math.sin(TAU * f * t) * Math.exp(-t / decay);
    s += 0.35 * Math.sin(TAU * f * 4 * t) * Math.exp(-t / (decay * 0.18));
    if (f * 9.9 < rate / 2) s += 0.12 * Math.sin(TAU * f * 9.9 * t) * Math.exp(-t / (decay * 0.06));
    if (t < 0.012) s += 0.3 * bp.run(r() * 2 - 1) * (1 - t / 0.012) * 4;
    out[i] = s * Math.min(1, t / 0.0015);
  }
  return edgeFade(out, rate);
}

/** Karplus–Strong pluck; `noise` adds a papery flick. */
export function pluck(
  f: number,
  rate: number,
  o: { dur?: number; damp?: number; bright?: number; noise?: number } = {},
): Float32Array {
  const { dur = 0.6, damp = 0.9, bright = 0.4, noise = 0 } = o;
  const out = alloc(dur, rate);
  const r = seeded(Math.round(f * 7));
  const n = Math.max(2, Math.round(rate / f));
  const line = new Float32Array(n);
  const lp = new Biquad(rate).set('lp', 2000 + bright * 8000, 0.7);
  for (let i = 0; i < n; i++) line[i] = lp.run(r() * 2 - 1);
  const hp = new Biquad(rate).set('bp', 3500, 0.8);
  const fb = 0.996 - damp * 0.02;
  let idx = 0;
  let prev = 0;
  for (let i = 0; i < out.length; i++) {
    const cur = line[idx] ?? 0;
    line[idx] = fb * (cur * (0.5 + 0.5 * bright) + prev * (0.5 - 0.5 * bright));
    prev = cur;
    idx = (idx + 1) % n;
    const t = i / rate;
    out[i] = cur + (noise ? noise * hp.run(r() * 2 - 1) * Math.exp(-t / 0.018) : 0);
  }
  return edgeFade(out, rate);
}

/** Retro synth stab: detuned saw + square through a resonant filter envelope. */
export function stab(f: number, rate: number, dur = 0.4, decay = 0.1, cut0 = 6000): Float32Array {
  const out = alloc(dur, rate);
  const lp = new Biquad(rate);
  let p1 = 0;
  let p2 = 0.3;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    if (i % 16 === 0) lp.set('lp', 400 + (cut0 - 400) * Math.exp(-t / decay), 3);
    const d1 = f / rate;
    const d2 = (f * 1.006) / rate;
    p1 = (p1 + d1) % 1;
    p2 = (p2 + d2) % 1;
    const saw = 2 * p1 - 1 - blep(p1, d1);
    const sq = (p2 < 0.5 ? 1 : -1) + blep(p2, d2) - blep((p2 + 0.5) % 1, d2);
    out[i] = lp.run(saw * 0.4 + sq * 0.6) * envAD(t, 0.002, decay * 1.6);
  }
  return edgeFade(out, rate);
}

/** Electric piano (FM 1:1 with a high tine). */
export function epiano(f: number, rate: number, dur = 2.6, decay = 0.9): Float32Array {
  const out = alloc(dur, rate);
  let pc = 0;
  let pm = 0;
  let pt = 0;
  const tine = f * 14 < rate / 2;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    pm += f / rate;
    pc += f / rate;
    pt += (f * 14) / rate;
    const mod = Math.sin(TAU * pm) * 1.4 * Math.exp(-t / 0.35);
    const s =
      Math.sin(TAU * pc + mod) + (tine ? 0.08 * Math.sin(TAU * pt) * Math.exp(-t / 0.03) : 0);
    out[i] = s * envAD(t, 0.002, decay) * (1 + 0.15 * Math.sin(TAU * 4.5 * t));
  }
  return edgeFade(out, rate);
}

/** Detuned-saw pad with a slow attack, held `hold` s then released. */
export function pad(
  f: number,
  rate: number,
  hold = 2.2,
  release = 0.6,
  cutoff = 1200,
): Float32Array {
  const out = alloc(hold + release, rate);
  const r = seeded(Math.round(f * 3));
  const ph = [r(), r(), r()];
  const lp = new Biquad(rate).set('lp', cutoff, 0.8);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    let s = 0;
    for (let v = 0; v < 3; v++) {
      const dt = (f * (1 + 0.008 * (v - 1))) / rate;
      const p = ((ph[v] ?? 0) + dt) % 1;
      ph[v] = p;
      s += 2 * p - 1 - blep(p, dt);
    }
    const env = Math.min(1, t / 0.5) * (t > hold ? Math.max(0, 1 - (t - hold) / release) : 1);
    out[i] = lp.run(s / 3) * env;
  }
  return edgeFade(out, rate);
}

/** Sine/triangle sub bass with exponential decay. */
export function sub(f: number, rate: number, dur = 1, decay = 0.5): Float32Array {
  const out = alloc(dur, rate);
  let p = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    p = (p + f / rate) % 1;
    const s = Math.sin(TAU * p) * 0.85 + (1 - 4 * Math.abs(p - 0.5)) * 0.15;
    out[i] = s * envAD(t, 0.005, decay);
  }
  return edgeFade(out, rate);
}

/** Kick: a sine whose pitch drops fast. */
export function kick(rate: number, f0 = 100, f1 = 44, decay = 0.2): Float32Array {
  const out = alloc(0.4, rate);
  let p = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    p += (f1 + (f0 - f1) * Math.exp(-t / 0.04)) / rate;
    out[i] = Math.sin(TAU * p) * Math.exp(-t / decay);
  }
  return edgeFade(out, rate);
}

/** Filtered noise hit (hats, brushes, crackle, thumps). */
export function noiseHit(
  rate: number,
  o: {
    type?: 'lp' | 'hp' | 'bp';
    f?: number;
    q?: number;
    decay?: number;
    dur?: number;
    seed?: number;
  } = {},
): Float32Array {
  const { type = 'hp', f = 7000, q = 0.7, decay = 0.04, dur = 0.2, seed = 5 } = o;
  const out = alloc(dur, rate);
  const r = seeded(seed);
  const fl = new Biquad(rate).set(type, f, q);
  for (let i = 0; i < out.length; i++) out[i] = fl.run(r() * 2 - 1) * envAD(i / rate, 0.001, decay);
  return edgeFade(out, rate);
}

/** Filtered-noise sweep (whoosh), rising or a swell. */
export function whoosh(
  rate: number,
  o: { dur?: number; f0?: number; f1?: number; q?: number; seed?: number } = {},
): Float32Array {
  const { dur = 0.4, f0 = 600, f1 = 6000, q = 3, seed = 9 } = o;
  const out = alloc(dur, rate);
  const r = seeded(seed);
  const bp = new Biquad(rate);
  for (let i = 0; i < out.length; i++) {
    const k = i / out.length;
    if (i % 16 === 0) bp.set('bp', f0 * Math.pow(f1 / f0, k), q);
    out[i] = bp.run(r() * 2 - 1) * Math.sin(Math.PI * k);
  }
  return edgeFade(out, rate);
}

export type Wave = 'sine' | 'tri' | 'saw' | 'square';
/** Pitched sweep (laser, boing, boost) with optional vibrato. */
export function sweep(
  f0: number,
  f1: number,
  rate: number,
  o: { dur?: number; wave?: Wave; cutoff?: number; vib?: number; vibHz?: number } = {},
): Float32Array {
  const { dur = 0.25, wave = 'sine', cutoff = 4000, vib = 0, vibHz = 8 } = o;
  const out = alloc(dur, rate);
  const lp = new Biquad(rate).set('lp', cutoff, 0.9);
  let p = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    let f = f0 * Math.pow(f1 / f0, Math.min(1, t / (dur * 0.8)));
    if (vib) f *= 1 + vib * Math.sin(TAU * vibHz * t);
    const dt = f / rate;
    p = (p + dt) % 1;
    let s: number;
    if (wave === 'saw') s = 2 * p - 1 - blep(p, dt);
    else if (wave === 'square') s = (p < 0.5 ? 1 : -1) + blep(p, dt) - blep((p + 0.5) % 1, dt);
    else if (wave === 'tri') s = 1 - 4 * Math.abs(p - 0.5);
    else s = Math.sin(TAU * p);
    out[i] = lp.run(s) * Math.min(1, t / 0.004) * Math.exp(-t / (dur * 0.45));
  }
  return edgeFade(out, rate);
}

/** 808 bass: a driven sine with a short pitch punch at the start. */
export function bass808(
  f: number,
  rate: number,
  dur = 1.2,
  decay = 0.7,
  drive = 2.2,
): Float32Array {
  const out = new Float32Array(Math.max(1, Math.ceil(dur * rate)));
  let p = 0;
  const norm = Math.tanh(drive);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    p += (f * (1 + 1.5 * Math.exp(-t / 0.015))) / rate;
    out[i] = (Math.tanh(Math.sin(TAU * p) * drive) / norm) * envAD(t, 0.002, decay);
  }
  return edgeFade(out, rate);
}

/** Hand clap: three quick noise bursts and a short tail. */
export function clap(rate: number): Float32Array {
  let out: Float32Array = new Float32Array(Math.ceil(0.3 * rate));
  for (let k = 0; k < 3; k++) {
    const b = noiseHit(rate, {
      type: 'bp',
      f: 1300,
      q: 1.1,
      decay: k === 2 ? 0.09 : 0.006,
      dur: 0.28,
      seed: 31 + k,
    });
    out = mix(out, b, 1, k * 0.011, rate);
  }
  return edgeFade(out.subarray(0, Math.ceil(0.3 * rate)).slice(), rate);
}

/** Snare: band-passed noise over a short falling tone. */
export function snare(rate: number): Float32Array {
  const n = noiseHit(rate, { type: 'bp', f: 2400, q: 0.6, decay: 0.12, dur: 0.35, seed: 41 });
  return edgeFade(mix(n, sweep(270, 190, rate, { dur: 0.12, cutoff: 3000 }), 0.8, 0, rate), rate);
}

/** Overdriven guitar note: a bright pluck through a soft clipper and a cab-like lowpass. */
export function dirt(f: number, rate: number, dur = 0.6, drive = 6, tone = 3600): Float32Array {
  const p = pluck(f, rate, { dur, damp: 0.4, bright: 0.85 });
  const lp = new Biquad(rate).set('lp', tone, 0.8);
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i++) out[i] = lp.run(Math.tanh((p[i] ?? 0) * drive) * 0.5);
  return edgeFade(out, rate);
}

/** Vocal-like synth chop: a saw through two formant band-passes with a little vibrato. */
export function vox(
  f: number,
  rate: number,
  vowel: 'oh' | 'ah' | 'ee' = 'oh',
  dur = 0.4,
): Float32Array {
  const [f1, f2] = vowel === 'ah' ? [750, 1200] : vowel === 'ee' ? [320, 2300] : [500, 900];
  const src = sweep(f, f, rate, { dur, wave: 'saw', cutoff: 6000, vib: 0.008, vibHz: 5.2 });
  const b1 = new Biquad(rate).set('bp', f1, 5);
  const b2 = new Biquad(rate).set('bp', f2, 6);
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) {
    const s = src[i] ?? 0;
    out[i] = b1.run(s) + 0.7 * b2.run(s);
  }
  return edgeFade(out, rate);
}
