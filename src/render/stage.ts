// PixiJS scene (Tech Spec §7.5). Draws in world units inside a board container scaled by the layout.
// Reads core state; never mutates it.
import 'pixi.js/unsafe-eval';
import {
  Application,
  BitmapText,
  Container,
  Graphics,
  Particle,
  ParticleContainer,
  type Texture,
} from 'pixi.js';
import {
  BALL_RADIUS as R,
  BOARD_H as H,
  BOARD_W as W,
  COLS,
  LAUNCH_Y,
  ROWS,
  type AimPreview,
  type Cell,
  type GameEvent,
  type PieceType,
  type RunState,
} from '../core/index';
import type { Layout } from './layout';
import { Motion, guideDots, type Sprite } from './motion';
import {
  DEFAULT_THEME,
  THEMES,
  hpTextColor,
  type PixiTheme,
  type ThemeId,
} from '../content/themes';

const BLOCK = 92;
/** The active theme's Pixi tokens (one renderer per page). */
let T: PixiTheme = THEMES[DEFAULT_THEME].pixi;

export interface GhostView {
  type: PieceType;
  at: { row: number; col: number };
  dir?: '/' | '\\';
  valid: boolean;
}

export interface Overlay {
  guide: AimPreview | null;
  ghost: GhostView | null;
  /** Portal entry already chosen while placing the exit. */
  dimTentative: boolean;
}

interface BlockView {
  g: Graphics;
  label: BitmapText;
  hp: number;
  seen: number;
}

export class Renderer {
  private readonly board = new Container();
  private readonly bg = new Graphics();
  private readonly blocks = new Container();
  private readonly labels = new Container();
  private readonly entities = new Graphics();
  private readonly ghost = new Graphics();
  private readonly guide = new Graphics();
  private readonly launch = new Graphics();
  private readonly launchLabel: BitmapText;
  private readonly balls: ParticleContainer;
  private readonly ballTex: Texture;
  private readonly particles: Particle[] = [];
  private readonly blockViews = new Map<number, BlockView>();
  private frame = 0;
  /** Events consumed so far (debug overlay). */
  eventsSeen = 0;
  private entityKey = '';
  private guideKey = '';
  private readonly motion = new Motion();
  private readonly glideOut: Sprite[] = [];
  private pendingRecall = false;
  private readonly pendingLands: number[] = [];
  private now = 0;
  private ghostKey = '';

  private constructor(private readonly app: Application) {
    const ballG = new Graphics().circle(0, 0, 32).fill(0xffffff);
    this.ballTex = app.renderer.generateTexture({ target: ballG, resolution: 2 });
    ballG.destroy();
    this.balls = new ParticleContainer({
      texture: this.ballTex,
      dynamicProperties: { position: true, color: true },
    });
    this.launchLabel = new BitmapText({
      text: '',
      style: {
        fontFamily: 'system-ui, sans-serif',
        fontSize: 40,
        fill: 0xffffff,
        fontWeight: 'bold',
      },
    });
    this.launchLabel.anchor.set(0, 0.5);
    this.launchLabel.tint = T.text;
    this.drawBackground();
    this.board.addChild(
      this.bg,
      this.blocks,
      this.labels,
      this.entities,
      this.ghost,
      this.guide,
      this.launch,
      this.balls,
      this.launchLabel,
    );
    app.stage.addChild(this.board);
  }

  static async create(host: HTMLElement): Promise<Renderer> {
    const app = new Application();
    await app.init({
      preference: 'webgl',
      antialias: true,
      backgroundAlpha: 0,
      resolution: Math.min(window.devicePixelRatio || 1, 3),
      autoDensity: true,
      resizeTo: host,
      autoStart: false,
      sharedTicker: false,
    });
    app.canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(app.canvas);
    return new Renderer(app);
  }

  resize(l: Layout): void {
    this.app.renderer.resize(l.viewport.w, l.viewport.h);
    this.board.position.set(l.boardRect.x, l.boardRect.y);
    this.board.scale.set(l.scale);
    this.render();
  }

  /** A different run is on screen: drop cached views. */
  reset(): void {
    for (const v of this.blockViews.values()) {
      v.g.destroy();
      v.label.destroy();
    }
    this.blockViews.clear();
    this.entityKey = '';
    this.guideKey = '';
    this.ghostKey = '';
    this.motion.clear();
    this.pendingRecall = false;
    this.pendingLands.length = 0;
  }

  /** Settings → Reduced motion (GDD §11): glides and slides become instant, the guide stands still. */
  setReducedMotion(on: boolean): void {
    this.motion.reduced = on;
    if (on) this.motion.clear();
    this.guideKey = '';
  }

  /** Switch theme live (GDD §11.1): redraw the background and invalidate every cached view. */
  setTheme(id: ThemeId): void {
    T = THEMES[id].pixi;
    this.bg.clear();
    this.drawBackground();
    for (const v of this.blockViews.values()) v.hp = Number.NaN;
    this.launchLabel.tint = T.text;
    this.entityKey = '';
    this.guideKey = '';
    this.ghostKey = '';
    this.render();
  }

  /** Motion juice (GDD §11): recall glides, landing slides, row slides. The rest arrives in M7. */
  consume(events: readonly GameEvent[], now: number): void {
    this.eventsSeen += events.length;
    for (const e of events) {
      if (e.t === 'turnEnded' && e.recalled) this.pendingRecall = true;
      else if (e.t === 'ballLanded') this.pendingLands.push(e.x);
      // A crushing loss advances the rows without a rowsAdvanced event; slide those too.
      else if (e.t === 'rowsAdvanced' || e.t === 'lost') this.motion.advance(now);
    }
  }

  draw(s: RunState, o: Overlay, now: number): void {
    this.frame++;
    this.now = now;
    const target = s.phase === 'AIMING' ? s.launchX : (s.nextLaunchX ?? s.launchX);
    if (this.pendingRecall) {
      // The balls were still drawn last frame: glide them from there.
      const from: { x: number; y: number }[] = [];
      for (const p of this.particles) if (p.alpha === 1) from.push({ x: p.x, y: p.y });
      this.motion.recall(from, { x: target, y: LAUNCH_Y }, now);
      this.pendingRecall = false;
    }
    for (const x of this.pendingLands) this.motion.land(x, target, LAUNCH_Y, now);
    this.pendingLands.length = 0;
    const dy = this.motion.slideOffset(now);
    this.blocks.y = dy;
    this.labels.y = dy;
    this.entities.y = dy;
    this.drawBlocks(s);
    this.drawEntities(s, o);
    this.drawGhost(o.ghost);
    this.drawGuide(s, o.guide);
    this.drawBalls(s);
    this.render();
  }

  render(): void {
    this.app.renderer.render(this.app.stage);
  }

  destroy(): void {
    this.app.destroy(true, { children: true, texture: true });
  }

  // ---- layers ---------------------------------------------------------------------------------

  private drawBackground(): void {
    const g = this.bg;
    g.roundRect(-6, -6, W + 12, H + 12, 30).fill(T.frame);
    g.roundRect(0, 0, W, H, 24).fill(T.board);
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) g.roundRect(c * 100 + 8, r * 100 + 8, 84, 84, 18);
    g.fill(T.slot);
    g.rect(0, H - 100, W, 100).fill({ color: T.danger, alpha: 0.08 });
    for (let x = 24; x <= W - 24; x += 14) g.circle(x, H - 100, 2.2);
    g.fill({ color: T.danger, alpha: 0.7 });
  }

  private drawBlocks(s: RunState): void {
    for (let i = 0; i < s.grid.length; i++) {
      const cell = s.grid[i];
      if (cell?.kind !== 'block') continue;
      const row = Math.floor(i / COLS) - s.offRows;
      const col = i % COLS;
      if (row < 0) continue;
      let v = this.blockViews.get(cell.id);
      if (!v) {
        v = {
          g: new Graphics(),
          label: new BitmapText({
            text: '',
            style: {
              fontFamily: 'system-ui, sans-serif',
              fontSize: 40,
              fill: 0xffffff,
              fontWeight: 'bold',
            },
          }),
          hp: -1,
          seen: 0,
        };
        v.label.anchor.set(0.5);
        this.blocks.addChild(v.g);
        this.labels.addChild(v.label);
        this.blockViews.set(cell.id, v);
      }
      v.seen = this.frame;
      const x = col * 100 + 4;
      const y = row * 100 + 4;
      if (v.hp !== cell.hp) {
        v.hp = cell.hp;
        drawBlock(v.g.clear(), cell.hp);
        v.label.text = Number.isFinite(cell.hp) ? String(cell.hp) : '';
        v.label.tint = hpTextColor(T, hpTier(cell.hp));
      }
      v.g.position.set(x, y);
      v.label.position.set(x + BLOCK / 2, y + BLOCK / 2);
    }
    for (const [id, v] of this.blockViews) {
      if (v.seen === this.frame) continue;
      v.g.destroy();
      v.label.destroy();
      this.blockViews.delete(id);
    }
  }

  /** Pickups, pieces, the launch marker: few and slow-changing, so redrawn only when they change. */
  private drawEntities(s: RunState, o: Overlay): void {
    const t = s.pieces.tentative;
    const key = `${s.turn}|${s.phase}|${s.launchX}|${s.nextLaunchX}|${s.ballCount}|${JSON.stringify(t)}|${o.dimTentative}|${entitySig(s)}`;
    if (key === this.entityKey) return;
    this.entityKey = key;
    const g = this.entities.clear();
    for (let i = 0; i < s.grid.length; i++) {
      const cell = s.grid[i];
      if (!cell || cell.kind === 'empty' || cell.kind === 'block') continue;
      const row = Math.floor(i / COLS) - s.offRows;
      if (row < 0) continue;
      drawCellEntity(g, cell, row, i % COLS, 1);
    }
    if (t) {
      const alpha = o.dimTentative ? 0.35 : 0.75;
      if (t.type === 'portal') {
        drawPiece(g, 'portal', t.entry.row, t.entry.col, undefined, alpha);
        drawPiece(g, 'portal', t.exit.row, t.exit.col, undefined, alpha);
      } else
        drawPiece(g, t.type, t.at.row, t.at.col, t.type === 'mirror' ? t.dir : undefined, alpha);
    }
    const l = this.launch.clear();
    if (s.phase === 'AIMING') {
      l.circle(s.launchX, LAUNCH_Y, R).fill(T.ball);
      this.launchLabel.text = `×${s.ballCount}`;
      // Beside the launch point, on the side with more room.
      const right = s.launchX < W - 140;
      this.launchLabel.anchor.set(right ? 0 : 1, 0.5);
      this.launchLabel.position.set(s.launchX + (right ? 24 : -24), LAUNCH_Y - 13);
      this.launchLabel.visible = true;
    } else {
      if (s.nextLaunchX !== null)
        l.circle(s.nextLaunchX, LAUNCH_Y, R).fill({ color: T.ball, alpha: 0.5 });
      this.launchLabel.visible = false;
    }
  }

  private drawGhost(gh: GhostView | null): void {
    const key = gh ? JSON.stringify(gh) : '';
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    const g = this.ghost.clear();
    if (!gh) return;
    const x = gh.at.col * 100;
    const y = gh.at.row * 100;
    g.rect(x + 2, y + 2, 96, 96)
      .fill({ color: gh.valid ? T.valid : T.invalid, alpha: 0.25 })
      .stroke({ color: gh.valid ? T.valid : T.invalid, width: 4 });
    drawPiece(g, gh.type, gh.at.row, gh.at.col, gh.dir, 0.9);
  }

  private drawGuide(s: RunState, p: AimPreview | null): void {
    const phase = this.motion.guidePhase(this.now);
    const key = s.phase === 'AIMING' && p ? `${pathKey(p)}|${phase.toFixed(1)}` : '';
    if (key === this.guideKey) return;
    this.guideKey = key;
    const g = this.guide.clear();
    if (!key || !p) return;
    // A faint line under the dots, fading segment by segment.
    const pts = p.points;
    for (let i = 1; i < pts.length; i++) {
      if (p.portalJumps.includes(i)) continue;
      const a = pts[i - 1];
      const b = pts[i];
      if (!a || !b) continue;
      g.moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .stroke({ color: T.guide, width: 5, alpha: 0.25 / i, cap: 'round' });
    }
    const shape = guideDots(pts, p.portalJumps, phase);
    for (const d of shape.dots) g.circle(d.x, d.y, d.r).fill({ color: T.guide, alpha: d.a });
    for (const b of shape.bounces)
      g.circle(b.x, b.y, 11).stroke({ color: T.accent, width: 3.5, alpha: 0.85 });
    if (shape.end)
      g.circle(shape.end.x, shape.end.y, R).stroke({ color: T.ball, width: 3, alpha: 0.45 });
  }

  private drawBalls(s: RunState): void {
    const n = s.balls.length;
    while (this.particles.length < n) {
      const p = new Particle({
        texture: this.ballTex,
        anchorX: 0.5,
        anchorY: 0.5,
        scaleX: R / 32,
        scaleY: R / 32,
        tint: T.ball,
        alpha: 0,
      });
      this.particles.push(p);
      this.balls.addParticle(p);
    }
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p) continue;
      const b = i < n ? s.balls[i] : undefined;
      if (b?.alive && s.phase === 'RESOLVING') {
        p.x = b.x;
        p.y = b.y;
        p.alpha = 1;
        p.tint = b.bonus ? T.bonusBall : T.ball;
      } else p.alpha = 0;
    }
    // Gliding balls (recall, landing) take the free particles.
    const g = this.motion.glides(this.now, this.glideOut);
    let k = 0;
    for (let i = 0; i < g; i++) {
      const sp = this.glideOut[i];
      if (!sp) continue;
      while (k < this.particles.length && this.particles[k]?.alpha !== 0) k++;
      let p = this.particles[k];
      if (!p) {
        p = new Particle({
          texture: this.ballTex,
          anchorX: 0.5,
          anchorY: 0.5,
          scaleX: R / 32,
          scaleY: R / 32,
          tint: T.ball,
          alpha: 0,
        });
        this.particles.push(p);
        this.balls.addParticle(p);
      }
      p.x = sp.x;
      p.y = sp.y;
      // Just under 1, so a glide is never mistaken for a live ball by the next recall.
      p.alpha = Math.min(sp.alpha, 0.999);
      p.tint = T.ball;
      k++;
    }
  }
}

// ---- drawing helpers ----------------------------------------------------------------------------

function entitySig(s: RunState): string {
  let sig = '';
  for (let i = 0; i < s.grid.length; i++) {
    const c = s.grid[i];
    if (c && c.kind !== 'empty' && c.kind !== 'block') sig += `${i}:${c.id},`;
  }
  return sig;
}

function pathKey(p: AimPreview): string {
  let k = '';
  for (const q of p.points) k += `${q.x.toFixed(1)},${q.y.toFixed(1)};`;
  return k;
}

/** HP tier on a log scale (1, 2–3, 4–7, 8–15, 16–31, 32+), so a block's colour is stable. */
function hpTier(hp: number): number {
  return Math.min(5, Math.max(0, Math.floor(Math.log2(Math.max(1, hp)))));
}

/** Multiply an 0xRRGGBB colour's channels by k (clamped). */
function shade(c: number, k: number): number {
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return (ch((c >> 16) & 0xff) << 16) | (ch((c >> 8) & 0xff) << 8) | ch(c & 0xff);
}

/** One block in local coordinates (0..BLOCK), in the theme's block style. */
function drawBlock(g: Graphics, hp: number): void {
  const steel = !Number.isFinite(hp);
  const color = steel ? T.steel : (T.blockRamp[hpTier(hp)] ?? T.steel);
  if (T.blockStyle === 'origami') {
    g.rect(3, 7, BLOCK, BLOCK).fill({ color: T.shadow, alpha: T.shadowAlpha });
    const ax = steel ? BLOCK / 2 : BLOCK * 0.42;
    const ay = steel ? BLOCK / 2 : BLOCK * 0.4;
    g.poly([0, 0, BLOCK, 0, ax, ay]).fill(shade(color, 1.18));
    g.poly([BLOCK, 0, BLOCK, BLOCK, ax, ay]).fill(shade(color, 0.86));
    g.poly([BLOCK, BLOCK, 0, BLOCK, ax, ay]).fill(shade(color, 0.7));
    g.poly([0, BLOCK, 0, 0, ax, ay]).fill(shade(color, 1.02));
    if (steel) g.rect(30, 30, 32, 32).fill(T.steelMark);
    return;
  }
  if (!steel)
    g.roundRect(0, 5, BLOCK, BLOCK, 18).fill({ color: T.shadow, alpha: T.shadowAlpha * 0.6 });
  g.roundRect(0, 0, BLOCK, BLOCK, 18).fill(color);
  if (steel) {
    const c = BLOCK / 2;
    g.moveTo(c - 13, c - 13)
      .lineTo(c + 13, c + 13)
      .moveTo(c + 13, c - 13)
      .lineTo(c - 13, c + 13)
      .stroke({ color: T.steelMark, width: 6, cap: 'round' });
    return;
  }
  g.roundRect(5, 4, BLOCK - 10, 38, 14).fill({ color: 0xffffff, alpha: T.highlightAlpha });
}

function drawCellEntity(g: Graphics, cell: Cell, row: number, col: number, alpha: number): void {
  const cx = col * 100 + 50;
  const cy = row * 100 + 50;
  if (cell.kind === 'pickup') {
    if (cell.type === 'ring') g.circle(cx, cy, 18).stroke({ color: T.ring, width: 7 });
    else if (cell.type === 'coin') g.circle(cx, cy, 16).fill(T.coin);
    else g.circle(cx, cy, 16).stroke({ color: T.laser, width: 6 });
  } else if (cell.kind === 'core') {
    const c = cell.golden ? T.coin : T.core;
    g.circle(cx, cy, 40).fill({ color: c, alpha: 0.18 });
    g.circle(cx, cy, 28).stroke({ color: c, width: 5 });
    g.circle(cx, cy, 13).fill(c);
  } else if (cell.kind === 'piece') {
    if (cell.type === 'mirror') drawPiece(g, 'mirror', row, col, cell.dir, alpha);
    else if (cell.type === 'portalEntry' || cell.type === 'portalExit')
      drawPiece(g, 'portal', row, col, undefined, alpha);
    else drawPiece(g, cell.type, row, col, undefined, alpha);
  }
}

function drawPiece(
  g: Graphics,
  type: PieceType,
  row: number,
  col: number,
  dir: '/' | '\\' | undefined,
  alpha: number,
): void {
  const x0 = col * 100;
  const y0 = row * 100;
  const cx = x0 + 50;
  const cy = y0 + 50;
  switch (type) {
    case 'bumper':
      g.circle(cx, cy + 4, 31).fill({ color: T.shadow, alpha: T.shadowAlpha * 0.6 * alpha });
      g.circle(cx, cy, 31).fill({ color: T.bumper, alpha });
      g.circle(cx, cy, 11).fill({ color: T.board, alpha });
      return;
    case 'mirror':
      if (dir === '\\') g.moveTo(x0 + 10, y0 + 10).lineTo(x0 + 90, y0 + 90);
      else g.moveTo(x0 + 10, y0 + 90).lineTo(x0 + 90, y0 + 10);
      g.stroke({ color: T.mirror, width: 12, alpha, cap: 'round' });
      return;
    case 'booster':
      g.poly([cx, cy - 26, cx + 24, cy + 20, cx - 24, cy + 20]).fill({
        color: T.booster,
        alpha,
      });
      return;
    case 'portal':
      g.ellipse(cx, cy, 31, 19).stroke({ color: T.portal, width: 7, alpha });
      g.ellipse(cx, cy, 11, 6).fill({ color: T.portal, alpha });
      return;
    case 'splitter':
      g.moveTo(cx, cy + 30)
        .lineTo(cx, cy)
        .lineTo(cx - 26, cy - 26)
        .moveTo(cx, cy)
        .lineTo(cx + 26, cy - 26);
      g.stroke({ color: T.splitter, width: 7, alpha });
      return;
  }
}
