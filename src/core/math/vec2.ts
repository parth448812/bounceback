export type Vec2 = { x: number; y: number };

export function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function length(v: Vec2): number {
  return Math.sqrt(v.x * v.x + v.y * v.y);
}

/** Unit vector in the direction of `v`, or null for zero / non-finite input (VEC-01). */
export function normalize(v: Vec2): Vec2 | null {
  const len = length(v);
  if (!(len > 0) || !Number.isFinite(len)) return null;
  return { x: v.x / len, y: v.y / len };
}

/** Reflect `v` about the unit normal `n`: v − 2(v·n)n (VEC-02). */
export function reflect(v: Vec2, n: Vec2): Vec2 {
  const k = 2 * dot(v, n);
  return { x: v.x - k * n.x, y: v.y - k * n.y };
}
