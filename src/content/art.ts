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
    case 'glow':
      return (
        circle(0, 0, 30, color).replace('/>', ' fill-opacity="0.18"/>') +
        circle(0, 0, 22, color).replace('/>', ' fill-opacity="0.3"/>') +
        circle(0, 0, 14, color).replace('/>', ' fill-opacity="0.55"/>') +
        circle(0, 0, 8, color)
      );
  }
}
