import { describe, expect, it } from 'vitest';
import { newContact, SEAM_D, SEAM_L, SEAM_R, SEAM_U, squareContact } from './contact';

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
