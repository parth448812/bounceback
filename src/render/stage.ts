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
  type Vec2,
} from '../core/index';
import type { Layout } from './layout';
import { THEME } from './theme';

const BLOCK = 92;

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
        fill: THEME.text,
        fontWeight: 'bold',
      },
    });
    this.launchLabel.anchor.set(0, 0.5);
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
  }

  /** Juice (GDD §11) arrives in M7; M3 only counts events and syncs state in draw(). */
  consume(events: readonly GameEvent[]): void {
    this.eventsSeen += events.length;
  }

  draw(s: RunState, o: Overlay): void {
    this.frame++;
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
    g.rect(0, 0, W, H).fill(THEME.board);
    for (let c = 1; c < COLS; c++) g.moveTo(c * 100, 0).lineTo(c * 100, H);
    for (let r = 1; r < ROWS; r++) g.moveTo(0, r * 100).lineTo(W, r * 100);
    g.stroke({ color: THEME.grid, width: 2 });
    g.rect(0, H - 100, W, 100).fill({ color: THEME.danger, alpha: 0.12 });
    g.rect(0, 0, W, H).stroke({ color: THEME.frame, width: 4 });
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
        v.g.clear();
        v.g.roundRect(0, 0, BLOCK, BLOCK, 10).fill(blockColor(cell.hp));
        v.label.text = Number.isFinite(cell.hp) ? String(cell.hp) : '';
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
      l.circle(s.launchX, LAUNCH_Y, R).fill(THEME.ball);
      this.launchLabel.text = `×${s.ballCount}`;
      // Beside the launch point, on the side with more room.
      const right = s.launchX < W - 140;
      this.launchLabel.anchor.set(right ? 0 : 1, 0.5);
      this.launchLabel.position.set(s.launchX + (right ? 24 : -24), LAUNCH_Y - 13);
      this.launchLabel.visible = true;
    } else {
      if (s.nextLaunchX !== null)
        l.circle(s.nextLaunchX, LAUNCH_Y, R).fill({ color: THEME.ball, alpha: 0.5 });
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
      .fill({ color: gh.valid ? THEME.valid : THEME.invalid, alpha: 0.25 })
      .stroke({ color: gh.valid ? THEME.valid : THEME.invalid, width: 4 });
    drawPiece(g, gh.type, gh.at.row, gh.at.col, gh.dir, 0.9);
  }

  private drawGuide(s: RunState, p: AimPreview | null): void {
    const key = s.phase === 'AIMING' && p ? pathKey(p) : '';
    if (key === this.guideKey) return;
    this.guideKey = key;
    const g = this.guide.clear();
    if (!key || !p) return;
    let carry = 0;
    for (let i = 0; i + 1 < p.points.length; i++) {
      if (p.portalJumps.includes(i + 1)) continue;
      const a = p.points[i];
      const b = p.points[i + 1];
      if (!a || !b) continue;
      carry = dots(g, a, b, carry);
    }
    g.fill({ color: THEME.guide, alpha: 0.9 });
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
        tint: THEME.ball,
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
        p.tint = b.bonus ? THEME.bonusBall : THEME.ball;
      } else p.alpha = 0;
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

const DOT_GAP = 26;
function dots(g: Graphics, a: Vec2, b: Vec2, carry: number): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return carry;
  let d = (DOT_GAP - carry) % DOT_GAP;
  for (; d <= len; d += DOT_GAP) g.circle(a.x + (dx * d) / len, a.y + (dy * d) / len, 5);
  return (carry + len) % DOT_GAP;
}

/** Colour by HP on a log scale (1, 2–3, 4–7, 8–15, 16–31, 32+), so a block's colour is stable. */
function blockColor(hp: number): number {
  if (!Number.isFinite(hp)) return THEME.steel;
  const ramp = THEME.blockRamp;
  const idx = Math.min(ramp.length - 1, Math.max(0, Math.floor(Math.log2(Math.max(1, hp)))));
  return ramp[idx] ?? THEME.steel;
}

function drawCellEntity(g: Graphics, cell: Cell, row: number, col: number, alpha: number): void {
  const cx = col * 100 + 50;
  const cy = row * 100 + 50;
  if (cell.kind === 'pickup') {
    if (cell.type === 'ring') g.circle(cx, cy, 18).stroke({ color: THEME.ring, width: 7 });
    else if (cell.type === 'coin') g.circle(cx, cy, 16).fill(THEME.coin);
    else g.circle(cx, cy, 16).stroke({ color: THEME.laser, width: 6 });
  } else if (cell.kind === 'core') {
    g.circle(cx, cy, 30).fill(cell.golden ? THEME.coin : THEME.core);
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
      g.circle(cx, cy, 30)
        .fill({ color: THEME.bumper, alpha })
        .stroke({ color: 0xffffff, width: 4, alpha });
      return;
    case 'mirror':
      if (dir === '\\') g.moveTo(x0 + 10, y0 + 10).lineTo(x0 + 90, y0 + 90);
      else g.moveTo(x0 + 10, y0 + 90).lineTo(x0 + 90, y0 + 10);
      g.stroke({ color: THEME.mirror, width: 10, alpha, cap: 'round' });
      return;
    case 'booster':
      g.poly([cx, cy - 26, cx + 24, cy + 20, cx - 24, cy + 20]).fill({
        color: THEME.booster,
        alpha,
      });
      return;
    case 'portal':
      g.ellipse(cx, cy, 30, 18).stroke({ color: THEME.portal, width: 6, alpha });
      return;
    case 'splitter':
      g.moveTo(cx, cy + 30)
        .lineTo(cx, cy)
        .lineTo(cx - 26, cy - 26)
        .moveTo(cx, cy)
        .lineTo(cx + 26, cy - 26);
      g.stroke({ color: THEME.splitter, width: 7, alpha });
      return;
  }
}
