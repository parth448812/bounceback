// Vector art for ball skins and trail shapes (GDD §13, Tech Spec §7.5): SVG markup in a −32…32
// box, shared by the Pixi renderer (Graphics.svg) and the Shop previews (inline <svg>). Pixi's SVG
// parser has no `transform`, so rotated shapes are emitted as points here.

const n = (v: number) => String(Math.round(v * 100) / 100);

export const circle = (x: number, y: number, r: number, fill: string) =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"/>`;

export const ring = (x: number, y: number, r: number, stroke: string, w: number) =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="none" stroke="${stroke}" stroke-width="${n(w)}"/>`;

export const path = (d: string, fill: string, extra = '') =>
  `<path d="${d}" fill="${fill}"${extra}/>`;

export const line = (d: string, stroke: string, w: number) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${n(w)}" stroke-linecap="round" stroke-linejoin="round"/>`;

export const poly = (pts: readonly (readonly [number, number])[], fill: string, extra = '') =>
  `<polygon points="${pts.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')}" fill="${fill}"${extra}/>`;

const rad = (deg: number) => (deg * Math.PI) / 180;

/** A star (or regular polygon when inner = outer) with `points` tips, first tip at `rot`°. */
export function starPts(
  points: number,
  outer: number,
  inner: number,
  rot = -90,
  cx = 0,
  cy = 0,
): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rad(rot + (i * 180) / points);
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

export function polygonPts(sides: number, r: number, rot = -90, cx = 0, cy = 0) {
  const out: [number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const a = rad(rot + (i * 360) / sides);
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/** A rotated ellipse outline as a closed path. */
export function ellipseD(rx: number, ry: number, rotDeg: number, cx = 0, cy = 0): string {
  const c = Math.cos(rad(rotDeg));
  const s = Math.sin(rad(rotDeg));
  let d = '';
  for (let i = 0; i <= 36; i++) {
    const t = rad(i * 10);
    const x = rx * Math.cos(t);
    const y = ry * Math.sin(t);
    d += `${i === 0 ? 'M' : 'L'}${n(cx + x * c - y * s)},${n(cy + x * s + y * c)} `;
  }
  return `${d}Z`;
}

/** Point on a circle (degrees, 0 = right, clockwise in screen space). */
const at = (r: number, deg: number): [number, number] => [
  r * Math.cos(rad(deg)),
  r * Math.sin(rad(deg)),
];

// ---- ball art ---------------------------------------------------------------------------------

const DARK = '#14161c';

function soccer(): string {
  let s = circle(0, 0, 30, '#f8f9fa');
  const inner = polygonPts(5, 10);
  for (let i = 0; i < 5; i++) {
    const [x, y] = inner[i] ?? [0, 0];
    const [ox, oy] = at(22, -90 + i * 72);
    s += line(`M${n(x)},${n(y)} L${n(ox)},${n(oy)}`, '#343a40', 1.6);
    s += poly(polygonPts(5, 6, -90 + i * 72 + 180, ox, oy), DARK);
  }
  return s + poly(inner, DARK) + ring(0, 0, 29.2, '#adb5bd', 1.6);
}

function vortex(): string {
  let s = circle(0, 0, 30, '#1b0b3a');
  const colors = ['#b197fc', '#e599f7', '#74c0fc'];
  for (let arm = 0; arm < 3; arm++) {
    let d = '';
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const [x, y] = at(4 + 23 * t, arm * 120 + t * 220);
      d += `${i === 0 ? 'M' : 'L'}${n(x)},${n(y)} `;
    }
    s += line(d, colors[arm] ?? '#fff', 3.4);
  }
  return s + circle(0, 0, 4.5, '#ffffff');
}

function atom(): string {
  let s = circle(0, 0, 30, '#14203a');
  for (const r of [0, 60, 120]) s += line(ellipseD(26, 9, r), '#7fd8ff', 2.2);
  for (const r of [0, 60, 120]) {
    const [x, y] = at(26, r);
    s += circle(x, y, 2.8, '#d0f4ff');
  }
  return s + circle(0, 0, 5.5, '#ff6b6b');
}

function donut(): string {
  let s = circle(0, 0, 30, '#e0a458');
  // Icing: a wavy pink ring.
  const pts: [number, number][] = [];
  for (let i = 0; i < 24; i++) pts.push(at(i % 2 === 0 ? 26 : 23.5, i * 15));
  s += poly(pts, '#ff7ab8');
  const sprinkles = ['#ffe066', '#74c0fc', '#ffffff', '#69db7c', '#b197fc', '#ffa94d'];
  for (let i = 0; i < 9; i++) {
    const [x, y] = at(i % 2 === 0 ? 18 : 14, i * 40 + 10);
    const [dx, dy] = at(2.6, i * 67);
    s += line(
      `M${n(x - dx)},${n(y - dy)} L${n(x + dx)},${n(y + dy)}`,
      sprinkles[i % sprinkles.length] ?? '#fff',
      2.2,
    );
  }
  return s + circle(0, 0, 9, '#c98a3e') + circle(0, 0, 6.5, '#3b2412');
}

function watermelon(): string {
  let s =
    circle(0, 0, 30, '#2f9e44') + circle(0, 0, 26.5, '#d3f9d8') + circle(0, 0, 23.5, '#ff4d6d');
  for (const [r, a] of [
    [14, 0],
    [14, 72],
    [14, 144],
    [14, 216],
    [14, 288],
    [6, 36],
    [6, 216],
  ] as const) {
    const [x, y] = at(r, a);
    s += circle(x, y, 2.2, '#212529');
  }
  return s;
}

function gem(): string {
  const outer = polygonPts(6, 30);
  const inner = polygonPts(6, 15);
  let s = poly(outer, '#4dabf7');
  for (let i = 0; i < 6; i++) {
    const a = outer[i] ?? [0, 0];
    const b = outer[(i + 1) % 6] ?? [0, 0];
    const c = inner[(i + 1) % 6] ?? [0, 0];
    const d = inner[i] ?? [0, 0];
    s += poly([a, b, c, d], i % 2 === 0 ? '#74c0fc' : '#339af0');
  }
  return s + poly(inner, '#d0ebff') + poly(polygonPts(6, 8, -60), '#ffffff', ' fill-opacity="0.6"');
}

function saw(): string {
  let s = poly(starPts(16, 31, 25, -90), '#adb5bd');
  s += circle(0, 0, 24, '#dee2e6') + ring(0, 0, 18, '#adb5bd', 2);
  for (let i = 0; i < 4; i++) {
    const [x, y] = at(12, 45 + i * 90);
    s += circle(x, y, 3, '#495057');
  }
  return s + circle(0, 0, 6, '#495057');
}

function flower(): string {
  let s = '';
  for (let i = 0; i < 6; i++) {
    const [x, y] = at(18, i * 60);
    s += circle(x, y, 11, i % 2 === 0 ? '#ff8fab' : '#ffa8c5');
  }
  return s + circle(0, 0, 11, '#ffd43b') + circle(-3, -3, 3, '#fff3bf');
}

function yinYang(): string {
  // Built from circles and one half-disc so both renderers draw it the same way.
  return (
    circle(0, 0, 30, '#f8f9fa') +
    path('M0,-30 A30,30 0 0 1 0,30 Z', '#16181d') +
    circle(0, -15, 15, '#f8f9fa') +
    circle(0, 15, 15, '#16181d') +
    circle(0, -15, 5, '#16181d') +
    circle(0, 15, 5, '#f8f9fa') +
    ring(0, 0, 29.2, '#495057', 1.6)
  );
}

function shuriken(): string {
  const tips = starPts(4, 31, 13, -90);
  let s = poly(tips, '#ced4da');
  // Shade one side of each blade.
  for (let i = 0; i < 4; i++) {
    const tip = tips[i * 2] ?? [0, 0];
    const notch = tips[i * 2 + 1] ?? [0, 0];
    s += poly([[0, 0], tip, notch], '#868e96');
  }
  return s + circle(0, 0, 6, '#343a40') + circle(0, 0, 3, '#16181d');
}

function eightBall(): string {
  return (
    circle(0, 0, 30, '#16181d') +
    circle(-5, -6, 13, '#f8f9fa') +
    ring(-5, -10.5, 3.6, '#16181d', 2.4) +
    ring(-5, -2.5, 4.4, '#16181d', 2.4) +
    circle(12, -16, 4, '#495057')
  );
}

// ---- 2026-12-10 batch -------------------------------------------------------------------------

/** Points along a circle from `a0`° to `a1`° (either direction), `steps` segments. */
function arcPts(r: number, a0: number, a1: number, steps: number, cx = 0, cy = 0) {
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const [x, y] = at(r, a0 + ((a1 - a0) * i) / steps);
    out.push([cx + x, cy + y]);
  }
  return out;
}

function cookie(): string {
  const edge: [number, number][] = [];
  for (let i = 0; i < 22; i++) edge.push(at(i % 2 === 0 ? 30 : 28.4, i * (360 / 22)));
  let s = poly(edge, '#c98a4b') + circle(0, 0, 26, '#e0a96d') + circle(-6, -8, 9, '#e8b981');
  const chips: readonly (readonly [number, number, number])[] = [
    [-12, -12, 3.6],
    [6, -16, 3.2],
    [16, -4, 3.8],
    [-2, 0, 3.4],
    [-16, 6, 3.2],
    [10, 12, 3.6],
    [-4, 17, 3],
    [20, 10, 2.4],
  ];
  for (const [x, y, r] of chips)
    s += circle(x, y, r, '#4a2c17') + circle(x - 1, y - 1, r * 0.35, '#7a4a2a');
  return s;
}

function volleyball(): string {
  let s = circle(0, 0, 30, '#f8f9fa');
  const colors = ['#ffd43b', '#339af0', '#ffd43b'];
  for (let i = 0; i < 3; i++) {
    const a = i * 120 - 90;
    const [ex, ey] = at(29, a);
    const [cx, cy] = at(18, a + 50);
    const [ex2, ey2] = at(29, a + 38);
    const [cx2, cy2] = at(20, a + 70);
    s += path(
      `M0,0 Q${n(cx)},${n(cy)} ${n(ex)},${n(ey)} L${n(ex2)},${n(ey2)} Q${n(cx2)},${n(cy2)} 0,0 Z`,
      colors[i] ?? '#fff',
    );
  }
  for (let i = 0; i < 3; i++) {
    const a = i * 120 - 90;
    const [ex, ey] = at(29, a);
    const [cx, cy] = at(18, a + 50);
    s += line(`M0,0 Q${n(cx)},${n(cy)} ${n(ex)},${n(ey)}`, '#1c3f66', 1.8);
  }
  return s + ring(0, 0, 29.2, '#1c3f66', 1.6);
}

function pizza(): string {
  let s = circle(0, 0, 30, '#d9902f') + circle(0, 0, 25.5, '#ffd166');
  for (let i = 0; i < 6; i++) {
    const [x, y] = at(25.5, i * 60);
    s += line(`M0,0 L${n(x)},${n(y)}`, '#e8a33d', 1.6);
  }
  for (const [r, a] of [
    [15, 25],
    [15, 145],
    [15, 265],
    [7, 330],
    [19, 85],
    [19, 205],
    [19, 320],
  ] as const) {
    const [x, y] = at(r, a);
    s += circle(x, y, 4.6, '#d62828') + circle(x - 1.2, y - 1.2, 1.3, '#ff6b6b');
  }
  for (const a of [55, 175, 295]) {
    const [x, y] = at(9, a);
    s += circle(x, y, 2.4, '#2b8a3e');
  }
  return s;
}

function orange(): string {
  let s = circle(0, 0, 30, '#f76707') + circle(0, 0, 27, '#fff4e6');
  for (let i = 0; i < 10; i++) {
    const a0 = i * 36 + 3;
    s += poly([[0, 0], ...arcPts(24.5, a0, a0 + 30, 4)], i % 2 === 0 ? '#ff922b' : '#ffa94d');
  }
  return s + circle(0, 0, 3.4, '#fff4e6') + circle(-8, -10, 4, '#ffd8a8');
}

function kiwi(): string {
  let s = circle(0, 0, 30, '#7a5230') + circle(0, 0, 27.5, '#94c94a') + circle(0, 0, 17, '#b5dc6e');
  for (let i = 0; i < 16; i++) {
    const [x, y] = at(i % 2 === 0 ? 12.5 : 14.5, i * 22.5);
    s += circle(x, y, 1.7, '#1b1b1b');
  }
  for (let i = 0; i < 12; i++) {
    const [a, b] = [at(19, i * 30 + 10), at(25, i * 30 + 10)];
    s += line(`M${n(a[0])},${n(a[1])} L${n(b[0])},${n(b[1])}`, '#b5dc6e', 1.2);
  }
  return s + circle(0, 0, 8, '#f4fbe6');
}

function peppermint(): string {
  let s = circle(0, 0, 30, '#f8f9fa');
  for (let i = 0; i < 8; i++) {
    const a0 = i * 45;
    // Curved stripes: each wedge's outer edge swings ahead of its inner edge.
    s += path(
      `M0,0 Q${n(at(16, a0 + 6)[0])},${n(at(16, a0 + 6)[1])} ${n(at(29, a0 + 18)[0])},${n(at(29, a0 + 18)[1])} ` +
        `L${n(at(29, a0 + 38)[0])},${n(at(29, a0 + 38)[1])} Q${n(at(16, a0 + 24)[0])},${n(at(16, a0 + 24)[1])} 0,0 Z`,
      i % 2 === 0 ? '#e03131' : '#ff8787',
    );
  }
  return (
    s +
    circle(0, 0, 5, '#f8f9fa') +
    ring(0, 0, 29.2, '#dee2e6', 1.6) +
    circle(-10, -12, 3, '#ffffff')
  );
}

function ladybug(): string {
  // Faces +x (the direction of travel).
  let s = circle(0, 0, 30, '#16181d') + circle(-5, 0, 25, '#e03131');
  s += line('M-29,0 L19,0', '#16181d', 2.4);
  for (const [x, y, r] of [
    [-15, -10, 4.4],
    [-15, 10, 4.4],
    [-3, -15, 3.8],
    [-3, 15, 3.8],
    [8, -8, 3.6],
    [8, 8, 3.6],
    [-24, 0, 2.8],
  ] as const)
    s += circle(x, y, r, '#16181d');
  return (
    s +
    circle(22, -7, 2.8, '#ffffff') +
    circle(22, 7, 2.8, '#ffffff') +
    circle(-12, -16, 2.4, '#ff8787')
  );
}

function earth(): string {
  return (
    circle(0, 0, 30, '#1c7ed6') +
    path('M-21,-15 Q-11,-26 0,-21 Q7,-13 -2,-7 Q-8,-1 -14,-5 Q-23,-6 -21,-15 Z', '#40c057') +
    path('M6,1 Q16,-5 23,5 Q25,16 14,22 Q6,25 4,14 Q2,8 6,1 Z', '#40c057') +
    path('M-25,7 Q-17,5 -14,13 Q-16,22 -22,18 Q-26,13 -25,7 Z', '#37b24d') +
    path('M10,-24 Q17,-21 15,-15 Q10,-14 9,-19 Z', '#37b24d') +
    line('M-13,23 Q-5,18 3,23', '#ffffff', 2.4) +
    line('M8,-8 Q15,-12 22,-8', '#ffffff', 2.2) +
    line('M-28,-4 Q-24,-7 -19,-5', '#ffffff', 2) +
    circle(-11, -12, 5, '#a5d8ff').replace('/>', ' fill-opacity="0.35"/>') +
    ring(0, 0, 29.2, '#a5d8ff', 1.6)
  );
}

function pinwheel(): string {
  const colors = ['#ff6b6b', '#ffd43b', '#4dabf7', '#69db7c'];
  const shades = ['#c92a2a', '#f59f00', '#1971c2', '#2b8a3e'];
  let s = '';
  for (let i = 0; i < 4; i++) {
    const a = i * 90 - 45;
    s += poly([[0, 0], at(31, a), at(18, a + 62)], colors[i] ?? '#fff');
    s += poly([[0, 0], at(31, a), at(14, a + 22)], shades[i] ?? '#000');
  }
  return s + circle(0, 0, 4.5, '#f8f9fa') + circle(0, 0, 2, '#868e96');
}

function compass(): string {
  // The needle points +x (the direction of travel).
  let s =
    circle(0, 0, 30, '#c9a227') + circle(0, 0, 26, '#fff9db') + ring(0, 0, 26, '#8a6d1a', 1.4);
  for (let i = 0; i < 16; i++) {
    const [a, b] = [at(i % 4 === 0 ? 19 : 22.5, i * 22.5), at(25, i * 22.5)];
    s += line(`M${n(a[0])},${n(a[1])} L${n(b[0])},${n(b[1])}`, '#5c4a1a', i % 4 === 0 ? 2 : 1.2);
  }
  s += poly(starPts(4, 13, 3.5, 45), '#e9d8a6');
  s += poly(
    [
      [22, 0],
      [0, -5.5],
      [0, 5.5],
    ],
    '#e03131',
  );
  s += poly(
    [
      [-22, 0],
      [0, -5.5],
      [0, 5.5],
    ],
    '#495057',
  );
  return s + circle(0, 0, 3.2, '#c9a227') + circle(0, 0, 1.4, '#5c4a1a');
}

function cog(): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = i * 36;
    pts.push(at(24, a - 13), at(31, a - 7), at(31, a + 7), at(24, a + 13));
  }
  let s = poly(pts, '#d9902f') + circle(0, 0, 23, '#f2b84b') + ring(0, 0, 17, '#d9902f', 2);
  for (let i = 0; i < 5; i++) {
    const [x, y] = at(11.5, i * 72 - 90);
    s += circle(x, y, 3.6, '#8a5a19');
  }
  return s + circle(0, 0, 5.5, '#8a5a19') + circle(0, 0, 2.6, '#ffe8a8');
}

function disco(): string {
  let s = circle(0, 0, 30, '#868e96');
  const shades = ['#dee2e6', '#adb5bd', '#f8f9fa', '#ced4da', '#a5d8ff', '#e9ecef', '#fcc2d7'];
  const step = 6;
  for (let row = 0; row < 10; row++) {
    const y = -30 + row * step;
    for (let col = 0; col < 10; col++) {
      const x = -30 + col * step;
      const corners: [number, number][] = [
        [x + 0.6, y + 0.6],
        [x + step - 0.6, y + 0.6],
        [x + step - 0.6, y + step - 0.6],
        [x + 0.6, y + step - 0.6],
      ];
      if (corners.some(([cx, cy]) => cx * cx + cy * cy > 29 * 29)) continue;
      s += poly(corners, shades[(row * 3 + col * 5) % shades.length] ?? '#fff');
    }
  }
  return (
    s +
    poly(starPts(4, 10, 2, -90, -11, -12), '#ffffff') +
    poly(starPts(4, 5, 1.2, -90, 12, 9), '#ffffff')
  );
}

function hypno(): string {
  let d = '';
  for (let i = 0; i <= 72; i++) {
    const t = i / 72;
    const [x, y] = at(1 + 27 * t, t * 1080);
    d += `${i === 0 ? 'M' : 'L'}${n(x)},${n(y)} `;
  }
  return (
    circle(0, 0, 30, '#f8f0ff') +
    line(d, '#7048e8', 4.6) +
    circle(0, 0, 3, '#7048e8') +
    ring(0, 0, 29.2, '#7048e8', 2)
  );
}

function starBlade(): string {
  const tips = starPts(8, 31, 11);
  let s = poly(tips, '#ced4da');
  for (let i = 0; i < 8; i++)
    s += poly([[0, 0], tips[i * 2] ?? [0, 0], tips[i * 2 + 1] ?? [0, 0]], '#868e96');
  s += ring(0, 0, 9, '#495057', 2.4);
  return s + circle(0, 0, 4.5, '#e03131') + circle(-1.2, -1.2, 1.4, '#ffa8a8');
}

function chakram(): string {
  // A hollow ring blade: teeth around a gold band, nothing in the middle.
  let s = '';
  for (let i = 0; i < 20; i++)
    s += poly([at(25, i * 18 - 6), at(31, i * 18 + 2), at(25, i * 18 + 8)], '#f08c00');
  s +=
    ring(0, 0, 21.5, '#ffd43b', 8) +
    ring(0, 0, 25, '#f59f00', 1.4) +
    ring(0, 0, 18, '#f59f00', 1.4);
  for (let i = 0; i < 4; i++) {
    const [x, y] = at(21.5, i * 90 + 45);
    s += circle(x, y, 3.2, '#e03131') + circle(x - 0.8, y - 0.8, 1, '#ffc9c9');
  }
  return s;
}

/** A rotated ellipse arc from parameter angle t0° to t1° as an open path. */
function ellipseArcD(rx: number, ry: number, rotDeg: number, t0: number, t1: number): string {
  const c = Math.cos(rad(rotDeg));
  const sn = Math.sin(rad(rotDeg));
  let d = '';
  for (let i = 0; i <= 18; i++) {
    const t = rad(t0 + ((t1 - t0) * i) / 18);
    const x = rx * Math.cos(t);
    const y = ry * Math.sin(t);
    d += `${i === 0 ? 'M' : 'L'}${n(x * c - y * sn)},${n(x * sn + y * c)} `;
  }
  return d;
}

function blackHole(): string {
  let s = circle(0, 0, 30, '#0b0820');
  for (const [x, y, r] of [
    [-18, -16, 1.2],
    [14, -21, 1],
    [21, 13, 1.2],
    [-12, 20, 0.9],
    [4, -26, 0.8],
  ] as const)
    s += circle(x, y, r, '#ffffff');
  // Back half of the disc, the hole, then the front half over it.
  s += line(ellipseArcD(28, 9, -18, 180, 360), '#ff922b', 5);
  s += circle(0, 0, 15, '#ffb35c').replace('/>', ' fill-opacity="0.35"/>');
  s += circle(0, 0, 12.5, '#000000') + ring(0, 0, 13, '#ffd43b', 1.6);
  s += line(ellipseArcD(28, 9, -18, 0, 180), '#ff922b', 5);
  s += line(ellipseArcD(28, 9, -18, 10, 170), '#ffe066', 2);
  return s;
}

/**
 * Prism Opal, the Supporter ball (GDD §13): a lavender opal with cyan, pink, gold, violet and mint
 * fire under a cut hexagonal prism face. Tuned to read at ~10 pt in play: saturated, mostly opaque
 * fire and a thick violet keyline instead of a pale pearl.
 */
function supporterPrism(): string {
  const o = (x: number, y: number, r: number, fill: string, a: number) =>
    `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" fill-opacity="${a}"/>`;
  const hex = polygonPts(6, 13);
  const facet = (i: number, fill: string, a: number) => {
    const p = hex[i] ?? [0, 0];
    const q = hex[(i + 1) % 6] ?? [0, 0];
    return poly([[0, 0], p, q], fill, ` fill-opacity="${a}"`);
  };
  const shades: readonly [string, number][] = [
    ['#ffffff', 0.6],
    ['#ffffff', 0.38],
    ['#4a2fa8', 0.26],
    ['#4a2fa8', 0.4],
    ['#ffffff', 0.22],
    ['#4a2fa8', 0.16],
  ];
  return (
    circle(0, 0, 30, '#e4d9ff') +
    o(-11, -9, 15.5, '#4fe0ff', 0.92) +
    o(11, 6, 16, '#ff6fd2', 0.88) +
    o(-5, 16, 11.5, '#ffc93c', 0.92) +
    o(13, -14, 10.5, '#8f6bff', 0.9) +
    o(-18, 9, 8.5, '#3fe0b0', 0.85) +
    shades.map(([c, a], i) => facet(i, c, a)).join('') +
    poly(hex, 'none', ' stroke="#ffffff" stroke-width="1.8" stroke-opacity="0.95"') +
    hex.map(([x, y]) => line(`M0,0 L${n(x)},${n(y)}`, '#ffffff', 0.9)).join('') +
    poly(starPts(4, 7, 1.6, -90, -15, -15), '#ffffff') +
    poly(starPts(4, 4, 0.9, -90, 17, 17), '#ffffff') +
    '<circle cx="0" cy="0" r="27.4" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-opacity="0.85"/>' +
    ring(0, 0, 30.4, '#5b3fc4', 3.2)
  );
}

const BALL_ART: Readonly<Record<string, string>> = {
  tennis:
    circle(0, 0, 30, '#d8f03f') +
    line('M-22,-20 Q-5,0 -22,20', '#ffffff', 3.6) +
    line('M22,-20 Q5,0 22,20', '#ffffff', 3.6),
  smiley:
    circle(0, 0, 30, '#ffd43b') +
    circle(-10, -8, 4, '#3b2a00') +
    circle(10, -8, 4, '#3b2a00') +
    line('M-15,6 Q0,22 15,6', '#3b2a00', 3.6) +
    ring(0, 0, 29, '#f59f00', 2),
  bullseye:
    circle(0, 0, 30, '#e03131') +
    circle(0, 0, 22, '#f8f9fa') +
    circle(0, 0, 14, '#e03131') +
    circle(0, 0, 6, '#f8f9fa'),
  eightball: eightBall(),
  basketball:
    circle(0, 0, 30, '#f08a24') +
    line('M0,-29 L0,29', '#2a1408', 2.4) +
    line('M-29,0 L29,0', '#2a1408', 2.4) +
    line('M-21,-21 Q-7,0 -21,21', '#2a1408', 2.4) +
    line('M21,-21 Q7,0 21,21', '#2a1408', 2.4),
  watermelon: watermelon(),
  yinyang: yinYang(),
  soccer: soccer(),
  donut: donut(),
  moon:
    circle(0, 0, 30, '#e9ecef') +
    circle(-8, -6, 6.5, '#ced4da') +
    circle(10, 8, 8, '#ced4da') +
    circle(9, -14, 4, '#ced4da') +
    circle(-12, 14, 3.5, '#ced4da') +
    circle(-9, -7, 3, '#dee2e6'),
  flower: flower(),
  eyeball:
    circle(0, 0, 30, '#f8f9fa') +
    line('M-26,-8 Q-18,-4 -14,-10', '#ff8787', 1.4) +
    line('M-25,10 Q-17,8 -12,13', '#ff8787', 1.4) +
    circle(11, 0, 14, '#339af0') +
    circle(12, 0, 7, '#16181d') +
    circle(16, -4, 2.6, '#ffffff'),
  sun:
    poly(starPts(12, 31, 22), '#ffa94d') +
    circle(0, 0, 21, '#ffd43b') +
    circle(-5, -6, 6, '#fff3bf'),
  shuriken: shuriken(),
  planet:
    circle(0, 0, 21, '#f59f4c') +
    path('M-20,-7 Q0,-3 20,-7 L21,-1 Q0,3 -21,-1 Z', '#ffd8a8') +
    path('M-17,9 Q0,12 17,9 L15,13 Q0,16 -15,13 Z', '#e8590c') +
    line(ellipseD(30, 8.5, -20), '#fff4e6', 3.4),
  gem: gem(),
  fireball:
    poly(starPts(9, 31, 17), '#ff6b2b') +
    poly(starPts(9, 25, 14, -70), '#ffa94d') +
    circle(0, 0, 13, '#ffe066') +
    circle(-3, -3, 5, '#fff9db'),
  atom: atom(),
  saw: saw(),
  vortex: vortex(),
  cookie: cookie(),
  volleyball: volleyball(),
  pizza: pizza(),
  orange: orange(),
  kiwi: kiwi(),
  peppermint: peppermint(),
  ladybug: ladybug(),
  earth: earth(),
  pinwheel: pinwheel(),
  compass: compass(),
  cog: cog(),
  disco: disco(),
  hypno: hypno(),
  starblade: starBlade(),
  chakram: chakram(),
  blackhole: blackHole(),
  'supporter-prism': supporterPrism(),
};

export function ballArt(slug: string): string {
  return BALL_ART[slug] ?? circle(0, 0, 30, '#ffffff');
}

// ---- trail shapes (white, tinted per dot) -----------------------------------------------------

export const TRAIL_SHAPES = [
  'dot',
  'spark',
  'star',
  'heart',
  'flame',
  'ring',
  'square',
  'puff',
  'snow',
  'shuriken',
  'confetti',
  'glow',
  'petal',
  'leaf',
  'note',
  'diamond',
  'coin',
  'paw',
  'feather',
  'chevron',
  'clover',
  'hex',
  'crescent',
] as const;
export type TrailShape = (typeof TRAIL_SHAPES)[number];

/** A trail shape's markup in `color` (the renderer uses white and tints it). Flames point left. */
export function trailShapeSvg(shape: TrailShape, color: string): string {
  switch (shape) {
    case 'dot':
      return circle(0, 0, 30, color);
    case 'spark':
      return poly(starPts(4, 31, 7), color);
    case 'star':
      return poly(starPts(5, 31, 13), color);
    case 'heart':
      return path(
        'M0,28 C-30,8 -30,-24 -13,-26 C-5,-27 0,-18 0,-14 C0,-18 5,-27 13,-26 C30,-24 30,8 0,28 Z',
        color,
      );
    case 'flame':
      return path('M-30,0 C-16,-4 4,-22 26,-10 C32,-4 32,4 26,10 C4,22 -16,4 -30,0 Z', color);
    case 'ring':
      return ring(0, 0, 26, color, 5) + circle(-9, -9, 5, color);
    case 'square':
      return poly(
        [
          [-24, -24],
          [24, -24],
          [24, 24],
          [-24, 24],
        ],
        color,
      );
    case 'puff':
      return (
        circle(0, 0, 30, color).replace('/>', ' fill-opacity="0.35"/>') +
        circle(0, 0, 22, color).replace('/>', ' fill-opacity="0.5"/>') +
        circle(0, 0, 14, color).replace('/>', ' fill-opacity="0.7"/>')
      );
    case 'snow': {
      let s = '';
      for (let i = 0; i < 3; i++) {
        const [x, y] = at(28, i * 60);
        s += line(`M${n(-x)},${n(-y)} L${n(x)},${n(y)}`, color, 5);
        for (const sgn of [1, -1]) {
          const [bx, by] = at(16 * sgn, i * 60);
          const [ex, ey] = at(9, i * 60 + 45 * sgn);
          s += line(`M${n(bx)},${n(by)} L${n(bx + ex * sgn)},${n(by + ey * sgn)}`, color, 4);
        }
      }
      return s;
    }
    case 'shuriken':
      return (
        poly(starPts(4, 31, 9, -45), color) +
        circle(0, 0, 5, '#000000').replace('fill="#000000"', `fill="${color}" fill-opacity="0.2"`)
      );
    case 'confetti':
      return poly(
        [
          [-26, -12],
          [26, -12],
          [26, 12],
          [-26, 12],
        ],
        color,
      );
    case 'petal':
      return path('M-28,0 C-16,-20 18,-22 28,-6 L21,0 L28,6 C18,22 -16,20 -28,0 Z', color);
    case 'leaf':
      return (
        path('M-30,0 Q-8,-26 24,-6 L30,0 L24,6 Q-8,26 -30,0 Z', color) +
        line('M-30,0 L22,0', color, 2.4).replace('/>', ' stroke-opacity="0.45"/>')
      );
    case 'note':
      return (
        circle(-8, 19, 10, color) +
        poly(
          [
            [0, 19],
            [3.6, 19],
            [3.6, -29],
            [0, -29],
          ],
          color,
        ) +
        path('M3.6,-29 Q24,-22 20,-2 Q15,-14 3.6,-15 Z', color)
      );
    case 'diamond':
      return (
        poly(
          [
            [0, -31],
            [21, 0],
            [0, 31],
            [-21, 0],
          ],
          color,
        ) +
        poly(
          [
            [0, -31],
            [21, 0],
            [0, 0],
          ],
          color,
          ' fill-opacity="0.45"',
        )
      );
    case 'coin':
      return (
        circle(0, 0, 22, color).replace('/>', ' fill-opacity="0.6"/>') +
        ring(0, 0, 26, color, 6) +
        poly(starPts(5, 13, 5.5), color)
      );
    case 'paw':
      // Toes point +x (the direction of travel).
      return (
        path('M-22,0 C-22,-16 4,-16 4,0 C4,16 -22,16 -22,0 Z', color) +
        circle(10, -17, 6, color) +
        circle(16, -6, 6, color) +
        circle(16, 6, 6, color) +
        circle(10, 17, 6, color)
      );
    case 'feather':
      return (
        path('M-30,0 L-20,-2 Q0,-20 28,-6 Q31,0 28,6 Q0,20 -20,2 Z', color) +
        line('M-30,0 L26,0', color, 2).replace('/>', ' stroke-opacity="0.4"/>') +
        line('M-4,-10 L4,-4 M6,-12 L12,-5 M-4,10 L4,4 M6,12 L12,5', color, 1.6).replace(
          '/>',
          ' stroke-opacity="0.4"/>',
        )
      );
    case 'chevron':
      // Points +x (the direction of travel).
      return poly(
        [
          [-16, -26],
          [6, -26],
          [30, 0],
          [6, 26],
          [-16, 26],
          [8, 0],
        ],
        color,
      );
    case 'clover': {
      let s = line('M0,0 Q10,18 6,30', color, 4);
      for (let i = 0; i < 4; i++) {
        const [x, y] = at(12, 45 + i * 90);
        s += circle(x, y, 11.5, color);
      }
      return s + circle(0, 0, 4, color);
    }
    case 'hex':
      return (
        poly(polygonPts(6, 30), color, ' fill-opacity="0.45"') +
        poly(polygonPts(6, 21), color) +
        poly(polygonPts(6, 11), color, ' fill-opacity="0.6"')
      );
    case 'crescent': {
      // Outer circle r 29 at the origin minus a circle r 22 centred at (10, 0).
      const outer = arcPts(29, 38, 322, 16);
      const inner = arcPts(22, -54.3, -305.7, 14, 10, 0);
      return poly([...outer, ...inner], color);
    }
    case 'glow':
      return (
        circle(0, 0, 30, color).replace('/>', ' fill-opacity="0.18"/>') +
        circle(0, 0, 22, color).replace('/>', ' fill-opacity="0.3"/>') +
        circle(0, 0, 14, color).replace('/>', ' fill-opacity="0.55"/>') +
        circle(0, 0, 8, color)
      );
  }
}
