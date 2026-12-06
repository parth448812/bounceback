// Contact functions (Tech Spec §4.3). Each writes { depth, nx, ny } into `out` and returns
// whether there is a contact. n points from the collider toward the ball. Allocation-free.
import { CELL, GEOM_EPS, MIRROR_INSET } from '../balance';

export interface Contact {
  depth: number;
  nx: number;
  ny: number;
}

export function newContact(): Contact {
  return { depth: 0, nx: 0, ny: 0 };
}

/** Seam flags: which orthogonal neighbours hold an on-board square-shaped block. */
export const SEAM_L = 1;
export const SEAM_R = 2;
export const SEAM_U = 4;
export const SEAM_D = 8;

function setFace(out: Contact, nx: number, ny: number, depth: number): true {
  out.nx = nx;
  out.ny = ny;
  out.depth = depth;
  return true;
}

/**
 * Ball (px,py,r) against the box [x0,x1]×[y0,y1].
 * Seam smoothing (RULE-FLIGHT-05): at a corner, a square neighbour across the seam turns the
 * contact into a face contact — horizontal neighbour → top/bottom face, vertical neighbour →
 * left/right face. With both, the deeper face wins (ties → the top/bottom face).
 */
export function squareContact(
  px: number,
  py: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  seam: number,
  out: Contact,
): boolean {
  const qx = px < x0 ? x0 : px > x1 ? x1 : px;
  const qy = py < y0 ? y0 : py > y1 ? y1 : py;
  const dx = px - qx;
  const dy = py - qy;
  const d2 = dx * dx + dy * dy;

  if (d2 > GEOM_EPS * GEOM_EPS) {
    if (d2 >= r * r) return false;
    const d = Math.sqrt(d2);
    if (dx !== 0 && dy !== 0 && seam !== 0) {
      // Corner contact: q is a corner of the box.
      const horiz = dx < 0 ? SEAM_L : SEAM_R; // neighbour across the vertical seam
      const vert = dy < 0 ? SEAM_U : SEAM_D; // neighbour across the horizontal seam
      const useYFace = (seam & horiz) !== 0;
      const useXFace = (seam & vert) !== 0;
      if (useYFace || useXFace) {
        const yDepth = r - Math.abs(dy);
        const xDepth = r - Math.abs(dx);
        if (useYFace && (!useXFace || yDepth >= xDepth)) {
          return setFace(out, 0, dy < 0 ? -1 : 1, yDepth);
        }
        return setFace(out, dx < 0 ? -1 : 1, 0, xDepth);
      }
    }
    out.nx = dx / d;
    out.ny = dy / d;
    out.depth = r - d;
    return true;
  }

  // Center inside (or on) the box: push out along the min-penetration axis.
  const dl = px - x0;
  const dr = x1 - px;
  const du = py - y0;
  const dd = y1 - py;
  let best = dl;
  let nx = -1;
  let ny = 0;
  if (dr < best) {
    best = dr;
    nx = 1;
  }
  if (du < best) {
    best = du;
    nx = 0;
    ny = -1;
  }
  if (dd < best) {
    best = dd;
    nx = 0;
    ny = 1;
  }
  return setFace(out, nx, ny, r + best);
}

/** Ball (px,py,r) against a bumper circle (cx,cy,R) (Tech Spec §4.3). */
export function bumperContact(
  px: number,
  py: number,
  cx: number,
  cy: number,
  bumperR: number,
  r: number,
  out: Contact,
): boolean {
  const dx = px - cx;
  const dy = py - cy;
  const reach = bumperR + r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= reach * reach) return false;
  const d = Math.sqrt(d2);
  if (d < GEOM_EPS) return setFace(out, 0, 1, reach - d);
  return setFace(out, dx / d, dy / d, reach - d);
}

/** Literal 1/√2 (DET-02): the unit normal component of a diagonal mirror. */
const DIAG = 0.7071067811865476;

/** Endpoints of a mirror in cell (row, col), written into `out` as [ax, ay, bx, by] (RULE-PC-11). */
export function mirrorSegment(row: number, col: number, dir: '/' | '\\', out: number[]): void {
  const x0 = col * CELL;
  const y0 = row * CELL;
  out[0] = x0 + MIRROR_INSET;
  out[2] = x0 + CELL - MIRROR_INSET;
  if (dir === '/') {
    out[1] = y0 + CELL - MIRROR_INSET;
    out[3] = y0 + MIRROR_INSET;
  } else {
    out[1] = y0 + MIRROR_INSET;
    out[3] = y0 + CELL - MIRROR_INSET;
  }
}

/**
 * Ball (px,py,r) against a two-sided mirror segment a–b (Tech Spec §4.3). Endpoints act as rounded
 * caps. A ball centered on the segment takes the segment normal facing its previous position.
 */
export function mirrorContact(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  r: number,
  prevX: number,
  prevY: number,
  out: Contact,
): boolean {
  const ex = bx - ax;
  const ey = by - ay;
  let t = ((px - ax) * ex + (py - ay) * ey) / (ex * ex + ey * ey);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = ax + t * ex;
  const qy = ay + t * ey;
  const dx = px - qx;
  const dy = py - qy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return false;
  const d = Math.sqrt(d2);
  if (d < GEOM_EPS) {
    // Mirrors are diagonal: the segment normal is (±1, ±1)/√2.
    let nx = (ey < 0 ? 1 : -1) * DIAG;
    let ny = (ex > 0 ? 1 : -1) * DIAG;
    if ((prevX - qx) * nx + (prevY - qy) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    return setFace(out, nx, ny, r - d);
  }
  return setFace(out, dx / d, dy / d, r - d);
}

export type TriShape = 'triNE' | 'triNW' | 'triSE' | 'triSW';

/**
 * Corner selectors per orientation: [v0 (right angle), v1 (vertical neighbour), v2 (horizontal
 * neighbour)], each as (useX1, useY1) flags. Edges: e0 = v0→v1, e1 = v1→v2 (hypotenuse), e2 = v2→v0.
 */
const TRI_CORNERS: Readonly<Record<TriShape, readonly number[]>> = {
  triNE: [1, 0, 1, 1, 0, 0],
  triNW: [0, 0, 0, 1, 1, 0],
  triSE: [1, 1, 1, 0, 0, 1],
  triSW: [0, 1, 0, 0, 1, 1],
};
/** Outward unit normals of e0, e1, e2 per orientation (hypotenuse uses the 1/√2 literal). */
const TRI_NORMALS: Readonly<Record<TriShape, readonly number[]>> = {
  triNE: [1, 0, -DIAG, DIAG, 0, -1],
  triNW: [-1, 0, DIAG, DIAG, 0, -1],
  triSE: [1, 0, -DIAG, -DIAG, 0, 1],
  triSW: [-1, 0, DIAG, -DIAG, 0, 1],
};

/** Triangle vertices [v0x, v0y, v1x, v1y, v2x, v2y] in the box (right angle first). */
export function triangleVertices(
  shape: TriShape,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  out: number[],
): void {
  const k = TRI_CORNERS[shape];
  for (let i = 0; i < 3; i++) {
    out[2 * i] = k[2 * i] === 1 ? x1 : x0;
    out[2 * i + 1] = k[2 * i + 1] === 1 ? y1 : y0;
  }
}

const tv = [0, 0, 0, 0, 0, 0];

/** Ball (px,py,r) against a right triangle in the box (Tech Spec §4.3). */
export function triangleContact(
  px: number,
  py: number,
  shape: TriShape,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  out: Contact,
): boolean {
  triangleVertices(shape, x0, y0, x1, y1, tv);
  const n = TRI_NORMALS[shape];
  // Signed distance to each edge line; all ≤ 0 means the center is inside (or on) the triangle.
  let maxSd = -Infinity;
  let maxEdge = 0;
  for (let e = 0; e < 3; e++) {
    const ax = tv[2 * e] as number;
    const ay = tv[2 * e + 1] as number;
    const sd = (px - ax) * (n[2 * e] as number) + (py - ay) * (n[2 * e + 1] as number);
    if (sd > maxSd) {
      maxSd = sd;
      maxEdge = e;
    }
  }
  if (maxSd <= 0) {
    return setFace(out, n[2 * maxEdge] as number, n[2 * maxEdge + 1] as number, r - maxSd);
  }
  // Outside: closest point over the three edge segments.
  let bestD2 = Infinity;
  let bestEdge = 0;
  let bqx = 0;
  let bqy = 0;
  for (let e = 0; e < 3; e++) {
    const ax = tv[2 * e] as number;
    const ay = tv[2 * e + 1] as number;
    const bx = tv[(2 * e + 2) % 6] as number;
    const by = tv[(2 * e + 3) % 6] as number;
    const ex = bx - ax;
    const ey = by - ay;
    let t = ((px - ax) * ex + (py - ay) * ey) / (ex * ex + ey * ey);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + t * ex;
    const qy = ay + t * ey;
    const d2 = (px - qx) * (px - qx) + (py - qy) * (py - qy);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestEdge = e;
      bqx = qx;
      bqy = qy;
    }
  }
  if (bestD2 >= r * r) return false;
  const d = Math.sqrt(bestD2);
  if (d < GEOM_EPS)
    return setFace(out, n[2 * bestEdge] as number, n[2 * bestEdge + 1] as number, r - d);
  return setFace(out, (px - bqx) / d, (py - bqy) / d, r - d);
}
