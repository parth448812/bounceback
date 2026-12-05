import type { Vec2 } from './vec2';

/** Closest point to (px,py) on segment A–B, written into `out` (GEO-01). Allocation-free. */
export function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  out: Vec2,
): Vec2 {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  out.x = ax + t * dx;
  out.y = ay + t * dy;
  return out;
}
