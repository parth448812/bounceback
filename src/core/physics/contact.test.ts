import { describe, expect, it } from 'vitest';
import {
  bumperContact,
  mirrorContact,
  mirrorSegment,
  newContact,
  SEAM_D,
  SEAM_L,
  SEAM_R,
  SEAM_U,
  squareContact,
  triangleContact,
  triangleVertices,
} from './contact';

// Block at (row 0, col 1) ⇒ box (104,4)–(196,96) (Test Plan §4.3).
const X0 = 104;
const Y0 = 4;
const X1 = 196;
const Y1 = 96;
const R = 12;

function hit(px: number, py: number, seam = 0) {
  const c = newContact();
  return squareContact(px, py, X0, Y0, X1, Y1, R, seam, c) ? c : null;
}

describe('square contact', () => {
  it('CON-01 a far ball has no contact', () => {
    expect(hit(300, 300)).toBeNull();
  });

  it('CON-02 face contact from the left: n = (-1,0), depth 2', () => {
    const c = hit(94, 50);
    expect(c).not.toBeNull();
    expect(c?.nx).toBe(-1);
    expect(c?.ny).toBe(0);
    expect(c?.depth).toBeCloseTo(2, 9);
  });

  it('CON-03 corner contact: diagonal normal, depth 12 - √128', () => {
    const c = hit(96, 104);
    expect(c?.nx).toBeCloseTo(-0.70710678, 8);
    expect(c?.ny).toBeCloseTo(0.70710678, 8);
    expect(c?.depth).toBeCloseTo(0.68629, 5);
  });

  it('CON-04 center inside: min-penetration face, depth r + distance', () => {
    const c = hit(110, 50);
    expect(c?.nx).toBe(-1);
    expect(c?.ny).toBe(0);
    expect(c?.depth).toBeCloseTo(18, 9);
  });

  it('CON-04 inside: each face wins when it is the nearest', () => {
    expect(hit(190, 50)).toMatchObject({ nx: 1, ny: 0 });
    expect(hit(150, 10)).toMatchObject({ nx: 0, ny: -1 });
    expect(hit(150, 90)).toMatchObject({ nx: 0, ny: 1 });
  });

  it('CON-08 degenerate exact-vertex case gives a unit, non-NaN normal', () => {
    for (const [px, py] of [
      [X0, Y0],
      [X1, Y0],
      [X0, Y1],
      [X1, Y1],
    ] as const) {
      const c = hit(px, py);
      expect(c).not.toBeNull();
      if (c === null) continue;
      expect(Number.isNaN(c.nx) || Number.isNaN(c.ny)).toBe(false);
      expect(Math.hypot(c.nx, c.ny)).toBeCloseTo(1, 12);
      expect(c.depth).toBeCloseTo(R, 9);
    }
  });

  it('CON-03 just out of corner reach → null', () => {
    expect(hit(96 - 8.5, 104 + 8.5)).toBeNull();
  });
});

describe('seam smoothing (RULE-FLIGHT-05)', () => {
  it('PHY-07 bottom corner with a square to the right → bottom-face contact', () => {
    // Bottom-right corner (196,96); ball below the seam at x = 200.
    const c = hit(200, 104, SEAM_R);
    expect(c).toMatchObject({ nx: 0, ny: 1 });
    expect(c?.depth).toBeCloseTo(4, 9);
  });

  it('PHY-07 top-left corner smooths to the top face with a left neighbour, left face with an upper one', () => {
    expect(hit(100, -4, SEAM_L)).toMatchObject({ nx: 0, ny: -1 });
    expect(hit(100, -4, SEAM_U)).toMatchObject({ nx: -1, ny: 0 });
    // Not across the seam that matters → stays a corner contact.
    const plain = hit(100, -4, SEAM_R | SEAM_D);
    expect(plain?.nx).toBeCloseTo(-4 / Math.sqrt(80), 12);
    expect(plain?.ny).toBeCloseTo(-8 / Math.sqrt(80), 12);
  });

  it('PHY-07 bottom-left corner: below-neighbour smooths to the left face', () => {
    expect(hit(100, 100, SEAM_D)).toMatchObject({ nx: -1, ny: 0 });
    expect(hit(100, 100, SEAM_L)).toMatchObject({ nx: 0, ny: 1 });
  });

  it('PHY-07 top-right corner smooths with right/upper neighbours', () => {
    expect(hit(200, 0, SEAM_R)).toMatchObject({ nx: 0, ny: -1 });
    expect(hit(200, 0, SEAM_U)).toMatchObject({ nx: 1, ny: 0 });
  });

  it('PHY-07 both seams: the deeper face wins', () => {
    // Bottom-right corner; ball nearer the bottom face line than the right face line.
    const c = hit(203, 99, SEAM_R | SEAM_D);
    expect(c).toMatchObject({ nx: 0, ny: 1 });
    expect(c?.depth).toBeCloseTo(9, 9);
    const d = hit(199, 103, SEAM_R | SEAM_D);
    expect(d).toMatchObject({ nx: 1, ny: 0 });
  });
});

describe('piece contacts (M2)', () => {
  it('CON-10 bumper in (0,1): (150,90) → n = (0,1), depth 2; (150,93) → null', () => {
    const c = newContact();
    expect(bumperContact(150, 90, 150, 50, 30, R, c)).toBe(true);
    expect(c.nx).toBe(0);
    expect(c.ny).toBe(1);
    expect(c.depth).toBeCloseTo(2, 12);
    expect(bumperContact(150, 93, 150, 50, 30, R, newContact())).toBe(false);
  });

  it('CON-10 bumper: a ball exactly at the center gets n = (0,1)', () => {
    const c = newContact();
    expect(bumperContact(150, 50, 150, 50, 30, R, c)).toBe(true);
    expect([c.nx, c.ny, c.depth]).toEqual([0, 1, 42]);
  });

  it('CON-11 mirror / in (0,1) is two-sided', () => {
    const seg = [0, 0, 0, 0];
    mirrorSegment(0, 1, '/', seg);
    const [ax, ay, bx, by] = seg as [number, number, number, number];
    const c = newContact();
    expect(mirrorContact(160, 50, ax, ay, bx, by, R, 170, 60, c)).toBe(true);
    expect(c.nx).toBeCloseTo(Math.SQRT1_2, 8);
    expect(c.ny).toBeCloseTo(Math.SQRT1_2, 8);
    expect(c.depth).toBeCloseTo(4.92893, 5);
    expect(mirrorContact(140, 50, ax, ay, bx, by, R, 130, 40, c)).toBe(true);
    expect(c.nx).toBeCloseTo(-Math.SQRT1_2, 8);
    expect(c.ny).toBeCloseTo(-Math.SQRT1_2, 8);
    expect(c.depth).toBeCloseTo(4.92893, 5);
    expect(mirrorContact(300, 300, ax, ay, bx, by, R, 300, 300, c)).toBe(false);
  });

  it('CON-11 mirror: a ball centered on the segment takes the normal facing its previous position', () => {
    const seg = [0, 0, 0, 0];
    mirrorSegment(0, 1, '/', seg);
    const [ax, ay, bx, by] = seg as [number, number, number, number];
    const c = newContact();
    expect(mirrorContact(150, 50, ax, ay, bx, by, R, 140, 40, c)).toBe(true);
    expect(c.nx).toBeLessThan(0);
    expect(c.ny).toBeLessThan(0);
    expect(Math.hypot(c.nx, c.ny)).toBeCloseTo(1, 12);
    expect(c.depth).toBe(12);
    expect(mirrorContact(150, 50, ax, ay, bx, by, R, 160, 60, c)).toBe(true);
    expect(c.nx).toBeGreaterThan(0);
    expect(c.ny).toBeGreaterThan(0);
  });

  it('CON-12 mirror endpoint cap: (102,96) beyond (110,90) → n = (-0.8, 0.6), depth 2', () => {
    const seg = [0, 0, 0, 0];
    mirrorSegment(0, 1, '/', seg);
    const [ax, ay, bx, by] = seg as [number, number, number, number];
    const c = newContact();
    expect(mirrorContact(102, 96, ax, ay, bx, by, R, 100, 98, c)).toBe(true);
    expect(c.nx).toBeCloseTo(-0.8, 12);
    expect(c.ny).toBeCloseTo(0.6, 12);
    expect(c.depth).toBeCloseTo(2, 12);
  });

  it('CON-13 mirror segments: / = (110,90)–(190,10), \\ = (110,10)–(190,90)', () => {
    const seg = [0, 0, 0, 0];
    mirrorSegment(0, 1, '/', seg);
    expect(seg).toEqual([110, 90, 190, 10]);
    mirrorSegment(0, 1, '\\', seg);
    expect(seg).toEqual([110, 10, 190, 90]);
    mirrorSegment(3, 5, '\\', seg);
    expect(seg).toEqual([510, 310, 590, 390]);
  });
});

describe('triangle contacts (M4, RULE-BLK-02)', () => {
  function tri(shape: 'triNE' | 'triNW' | 'triSE' | 'triSW', px: number, py: number) {
    const c = newContact();
    return triangleContact(px, py, shape, X0, Y0, X1, Y1, R, c) ? c : null;
  }

  it('CON-05 triSW: ball (160,50) → n ≈ (0.70710678, -0.70710678), depth ≈ 4.92893', () => {
    const c = tri('triSW', 160, 50);
    expect(c?.nx).toBeCloseTo(0.70710678, 8);
    expect(c?.ny).toBeCloseTo(-0.70710678, 8);
    expect(c?.depth).toBeCloseTo(4.92893, 5);
  });

  it('CON-06 triSW: ball (94,60) → n = (-1,0)', () => {
    const c = tri('triSW', 94, 60);
    expect(c?.nx).toBe(-1);
    expect(c?.ny).toBe(0);
    expect(c?.depth).toBeCloseTo(2, 9);
  });

  it('CON-07 triSW: ball (180,20) in the empty half → null', () => {
    expect(tri('triSW', 180, 20)).toBeNull();
  });

  it('CON-08 triangles: exact vertices and a ball inside give unit, non-NaN normals', () => {
    for (const shape of ['triNE', 'triNW', 'triSE', 'triSW'] as const) {
      for (const [px, py] of [
        [X0, Y0],
        [X1, Y0],
        [X0, Y1],
        [X1, Y1],
        [150, 50],
      ] as const) {
        const c = tri(shape, px, py);
        if (c === null) continue;
        expect(Number.isNaN(c.nx) || Number.isNaN(c.ny)).toBe(false);
        expect(Math.hypot(c.nx, c.ny)).toBeCloseTo(1, 12);
      }
    }
    // Inside triSW near its bottom edge: pushed down out of the bottom face.
    expect(tri('triSW', 120, 90)).toMatchObject({ nx: 0, ny: 1 });
  });

  it('CON-09 vertex lists of all four orientations (right angle first)', () => {
    const out = [0, 0, 0, 0, 0, 0];
    const table = {
      triNE: [196, 4, 196, 96, 104, 4],
      triNW: [104, 4, 104, 96, 196, 4],
      triSE: [196, 96, 196, 4, 104, 96],
      triSW: [104, 96, 104, 4, 196, 96],
    } as const;
    for (const shape of ['triNE', 'triNW', 'triSE', 'triSW'] as const) {
      triangleVertices(shape, X0, Y0, X1, Y1, out);
      expect(out, shape).toEqual(table[shape]);
    }
  });
});
