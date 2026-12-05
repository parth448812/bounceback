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
