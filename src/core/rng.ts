// Seeded RNG (Tech Spec §3): sfc32 with 128-bit state, seeded by splitmix32.
// State is a plain [a, b, c, d] tuple of uint32 so it serializes into snapshots as-is.

export type RngState = [number, number, number, number];

const TWO_POW_32 = 4294967296;

/** Fill an sfc32 state from `seed` with four splitmix32 outputs, then discard 12 outputs. */
export function seedRng(seed: number): RngState {
  let x = seed | 0;
  const next = (): number => {
    x = (x + 0x9e3779b9) | 0;
    let z = x;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    return (z ^ (z >>> 15)) >>> 0;
  };
  const s: RngState = [next(), next(), next(), next()];
  for (let i = 0; i < 12; i++) nextU32(s);
  return s;
}

/** sfc32 step; mutates `s`, returns a uint32. */
export function nextU32(s: RngState): number {
  let a = s[0];
  let b = s[1];
  let c = s[2];
  let d = s[3];
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  s[0] = a >>> 0;
  s[1] = b >>> 0;
  s[2] = c >>> 0;
  s[3] = d >>> 0;
  return t >>> 0;
}

/** Uniform in [0, 1). */
export function nextFloat(s: RngState): number {
  return nextU32(s) / TWO_POW_32;
}

/** Uniform integer in [lo, hi], inclusive. */
export function randInt(s: RngState, lo: number, hi: number): number {
  return lo + Math.floor(nextFloat(s) * (hi - lo + 1));
}

/** True with probability p (always draws exactly once). */
export function chance(s: RngState, p: number): boolean {
  return nextFloat(s) < p;
}

/** Fisher–Yates from the end; returns the same array. */
export function shuffleInPlace<T>(s: RngState, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(s, 0, i);
    const tmp = arr[i] as T;
    arr[i] = arr[j] as T;
    arr[j] = tmp;
  }
  return arr;
}
