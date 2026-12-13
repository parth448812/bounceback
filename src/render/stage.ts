// PixiJS scene (Tech Spec §7.5). Draws in world units inside a board container scaled by the layout.
// Reads core state; never mutates it.
import 'pixi.js/unsafe-eval';
import { GAME_FONT } from './font';
import {
  Application,
  BitmapText,
  ColorMatrixFilter,
  Container,
  Graphics,
  Particle,
  ParticleContainer,
  Ticker,
  type Texture,
} from 'pixi.js';
import {
  BALL_RADIUS as R,
  BOARD_H as H,
  BOARD_W as W,
  COLS,
  LAUNCH_Y,
  ROWS,
  dangerColumns,
  type AimPreview,
  type BlockCell,
  type Cell,
  type GameEvent,
  type PieceType,
  type RunState,
} from '../core/index';
import type { Layout } from './layout';
import {
  FloatTexts,
  IMPLODE_MS,
  SQUASH_MS,
  Shake,
  Sparks,
  breathe,
  lossGrey,
  hitPulse,
  implode,
  sparkCount,
  squash,
} from './juice';
import {
  Motion,
  TrailBuffer,
  dangerPulse,
  guideDots,
  trailStyle,
  type BallTrail,
  type TrailDotStyle,
  type Sprite,
} from './motion';
import { trailShapeSvg, type TrailShape } from '../content/art';
import {
  CLASSIC_BALL,
  NO_TRAIL,
  RAINBOW,
  ballById,
  trailById,
  type BallSkin,
  type TrailDef,
} from '../content/cosmetics';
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
  /** After a rewind, the path of the shot taken back (RULE-TURN-08), drawn faint red. */
  lastShot?: AimPreview | null;
  ghost: GhostView | null;
  /** Portal entry already chosen while placing the exit. */
  dimTentative: boolean;
  /** Previous-tick ball positions and how far the next tick is (render interpolation). */
  trail?: BallTrail;
  alpha?: number;
}

interface BlockView {
  g: Graphics;
  label: BitmapText;
  /** What the graphics were drawn for (hp, type, shape, direction); '' forces a redraw. */
  key: string;
  seen: number;
  /** Block color last drawn (shards on destroy) and when a ball last hit it (pulse). */
  color: number;
  hitAt: number;
}

interface PickupSpot {
  x: number;
  y: number;
  type: 'ring' | 'coin' | 'laserH' | 'laserV' | 'laserX';
}

/** A short-lived effect drawn on the FX layer (GDD §11; skipped under Reduced motion). */
interface Fx {
  kind: 'beamH' | 'beamV' | 'blast' | 'ring' | 'flash' | 'burst' | 'area';
  color: number;
  x: number;
  y: number;
  start: number;
  ms: number;
}

export class Renderer {
  private readonly board = new Container();
  private readonly bg = new Graphics();
  private readonly blocks = new Container();
  private readonly labels = new Container();
  private readonly entities = new Graphics();
  private readonly ghost = new Graphics();
  private readonly guide = new Graphics();
  private readonly lastShot = new Graphics();
  private readonly fx = new Graphics();
  private readonly fxList: Fx[] = [];
  private readonly pendingPortals: number[] = [];
  private readonly launch = new Graphics();
  /** Danger warning: band and cell glow under the blocks, outlines and board edge over them. */
  private readonly dangerUnder = new Graphics();
  private readonly dangerOver = new Graphics();
  private readonly dangerCols: number[] = [];
  /** Pickups: drawn every frame (they breathe), above the cached entities. */
  private readonly pickups = new Graphics();
  private readonly pickupSpots = new Map<number, PickupSpot>();
  private readonly sparks = new Sparks();
  /** Performance mode (Tech Spec §7.5): fewer sparks, no trails. */
  private perf = false;
  /** Bumper id → when a ball last hit it (squash, GDD §11). */
  private readonly squashes = new Map<number, number>();
  private readonly squashOut = { sx: 1, sy: 1 };
  /** Where the Core was last drawn (events carry no position) and the implosion, if any. */
  private readonly coreSpot = { x: -1, y: -1, golden: false };
  private readonly implodeFx = { x: 0, y: 0, color: 0, start: -1 };
  private readonly implodeOut = { core: 1, ring: 0, alpha: 1 };
  /** Lose finale: the board desaturates (GDD §11). */
  private lostAt = -1;
  private readonly desat = new ColorMatrixFilter();
  private readonly shake = new Shake();
  private readonly shakeOut = { x: 0, y: 0 };
  private readonly floats = new FloatTexts();
  private readonly floatLayer = new Container();
  private readonly floatViews: BitmapText[] = [];
  /** Ball ids whose position is needed for a burst (boost, bonus ball) once drawn. */
  private readonly pendingBallFx: { id: number; kind: 'boost' | 'spawn' }[] = [];
  private readonly ballPos = { x: 0, y: 0 };
  private readonly launchLabel: BitmapText;
  private readonly balls: ParticleContainer;
  private ballTex: Texture;
  private readonly particles: Particle[] = [];
  /** Equipped cosmetics (GDD §13). */
  private skin: BallSkin = CLASSIC_BALL;
  private trailDef: TrailDef = NO_TRAIL;
  private readonly trails: ParticleContainer;
  private dotTex: Texture;
  private trailShape: TrailShape = 'dot';
  private readonly dotStyle: TrailDotStyle = { alpha: 0, scale: 0, rotation: 0, side: 0, color: 0 };
  private readonly trailParticles: Particle[] = [];
  private readonly trailBuf = new TrailBuffer(64);
  private readonly blockViews = new Map<number, BlockView>();
  private frame = 0;
  /** Events consumed so far (debug overlay). */
  eventsSeen = 0;
  private entityKey = '';
  private guideKey = '';
  private lastShotKey = '';
  private readonly motion = new Motion();
  private readonly glideOut: Sprite[] = [];
  private pendingRecall = false;
  private readonly pendingLands: number[] = [];
  private now = 0;
  private ghostKey = '';

  private constructor(private readonly app: Application) {
    this.ballTex = this.skinTexture(this.skin);
    this.dotTex = this.svgTexture(trailShapeSvg('dot', '#ffffff'));
    this.balls = new ParticleContainer({
      texture: this.ballTex,
      dynamicProperties: { position: true, color: true, rotation: true, vertex: true },
    });
    this.trails = new ParticleContainer({
      texture: this.dotTex,
      dynamicProperties: { position: true, color: true, vertex: true, rotation: true },
    });
    this.launchLabel = new BitmapText({
      text: '',
      style: {
        fontFamily: GAME_FONT,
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
      this.dangerUnder,
      this.blocks,
      this.labels,
      this.dangerOver,
      this.entities,
      this.pickups,
      this.ghost,
      this.lastShot,
      this.guide,
      this.launch,
      this.trails,
      this.balls,
      this.fx,
      this.floatLayer,
      this.launchLabel,
    );
    for (let i = 0; i < 8; i++) {
      const t = new BitmapText({
        text: '',
        style: {
          fontFamily: GAME_FONT,
          fontSize: 44,
          fill: 0xffffff,
          fontWeight: 'bold',
        },
      });
      t.anchor.set(0.5);
      t.visible = false;
      this.floatViews.push(t);
      this.floatLayer.addChild(t);
    }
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
    // NFR-06, QA-T5-01: Pixi's system ticker (its event system and GC scheduler) asked for an
    // animation frame every vsync for as long as the app lived, menus and Pause included. All input
    // goes through intents (ADR 0008), so the event system is detached for good; the system ticker
    // only runs while the game loop does (setActive).
    app.renderer.events.setTargetElement(null as unknown as HTMLElement);
    Ticker.system.autoStart = false;
    Ticker.system.stop();
    app.canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(app.canvas);
    return new Renderer(app);
  }

  /** Run Pixi's housekeeping ticker (texture and renderable GC) only while the game loop runs. */
  setActive(on: boolean): void {
    if (on) Ticker.system.start();
    else Ticker.system.stop();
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
    this.lastShotKey = '';
    this.ghostKey = '';
    this.motion.clear();
    this.pendingRecall = false;
    this.pendingLands.length = 0;
    this.fxList.length = 0;
    this.pendingPortals.length = 0;
    this.pendingBallFx.length = 0;
    this.pickupSpots.clear();
    this.fx.clear();
    this.squashes.clear();
    this.coreSpot.x = -1;
    this.implodeFx.start = -1;
    this.lostAt = -1;
    this.board.filters = [];
  }

  /** Performance mode (Tech Spec §7.5): sparks ×0.3 and no trails. */
  setPerformanceMode(on: boolean): void {
    this.perf = on;
  }

  private spark(
    x: number,
    y: number,
    n: number,
    speed: number,
    lifeMs: number,
    color: number,
    size: number,
    now: number,
  ): void {
    this.sparks.burst(x, y, sparkCount(n, this.perf), speed, lifeMs, color, size, now);
  }

  /** Settings → Reduced motion (GDD §11): glides and slides become instant, the guide stands still. */
  setReducedMotion(on: boolean): void {
    this.motion.reduced = on;
    this.shake.reduced = on;
    if (on) this.motion.clear();
    this.guideKey = '';
    this.lastShotKey = '';
  }

  /** Equip a ball skin and trail (GDD §13). Unknown ids fall back to Classic / None. */
  setCosmetics(ballId: string, trailId: string): void {
    const skin = ballById(ballId) ?? CLASSIC_BALL;
    this.trailDef = trailById(trailId) ?? NO_TRAIL;
    const shape = this.trailDef.shape ?? 'dot';
    if (shape !== this.trailShape) {
      this.trailShape = shape;
      const old = this.dotTex;
      this.dotTex = this.svgTexture(trailShapeSvg(shape, '#ffffff'));
      this.trails.texture = this.dotTex;
      for (const p of this.trailParticles) p.texture = this.dotTex;
      old.destroy(true);
    }
    if (skin.id !== this.skin.id) {
      this.skin = skin;
      const old = this.ballTex;
      this.ballTex = this.skinTexture(skin);
      this.balls.texture = this.ballTex;
      for (const p of this.particles) p.texture = this.ballTex;
      old.destroy(true);
    }
    this.entityKey = '';
    this.render();
  }

  /** The ball texture: a white disc (tinted per theme) for Classic, the skin's colours otherwise. */
  private skinTexture(skin: BallSkin): Texture {
    if (skin.art) return this.svgTexture(skin.art);
    const g = new Graphics();
    drawBallSkin(g, 0, 0, 32, skin, 0xffffff);
    const tex = this.app.renderer.generateTexture({ target: g, resolution: 2 });
    g.destroy();
    return tex;
  }

  /** A texture from art markup in the −32…32 box, centred (an invisible disc pins the bounds). */
  private svgTexture(markup: string): Texture {
    const g = new Graphics().circle(0, 0, 32).fill({ color: 0, alpha: 0.001 });
    g.svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-32 -32 64 64">${markup}</svg>`);
    const tex = this.app.renderer.generateTexture({ target: g, resolution: 2 });
    g.destroy();
    return tex;
  }

  /** Switch theme live (GDD §11.1): redraw the background and invalidate every cached view. */
  setTheme(id: ThemeId): void {
    T = THEMES[id].pixi;
    this.bg.clear();
    this.drawBackground();
    for (const v of this.blockViews.values()) v.key = '';
    this.launchLabel.tint = T.text;
    this.entityKey = '';
    this.guideKey = '';
    this.lastShotKey = '';
    this.ghostKey = '';
    this.render();
  }

  /** Motion juice (GDD §11): recall glides, landing slides, row slides. The rest arrives in M7. */
  consume(events: readonly GameEvent[], now: number): void {
    this.eventsSeen += events.length;
    const rm = this.motion.reduced;
    for (const e of events) {
      switch (e.t) {
        case 'turnEnded':
          if (e.recalled) this.pendingRecall = true;
          break;
        case 'ballLanded':
          this.pendingLands.push(e.x);
          break;
        // A crushing loss advances the rows without a rowsAdvanced event; slide those too.
        case 'rowsAdvanced':
          this.motion.advance(now);
          break;
        case 'lost':
          this.motion.advance(now);
          this.lostAt = now;
          break;
        case 'ballBounced':
          if (e.surface === 'bumper' && e.entityId !== undefined && !rm)
            this.squashes.set(e.entityId, now);
          break;
        case 'blockHit': {
          const v = this.blockViews.get(e.blockId);
          if (!v) break;
          v.hitAt = now;
          if (e.by === 'laser' && !rm) this.spark(v.g.x, v.g.y, 6, 420, 260, T.laser, 7, now);
          break;
        }
        case 'blockDestroyed': {
          if (rm) break;
          const color = this.blockViews.get(e.blockId)?.color ?? T.steel;
          const x = e.col * 100 + 50;
          const y = e.row * 100 + 50;
          this.spark(x, y, 8, 620, 360, color, 13, now);
          this.spark(x, y, 4, 380, 300, 0xffffff, 6, now);
          break;
        }
        case 'pickupCollected': {
          const p = this.pickupSpots.get(e.pickupId);
          if (!p || rm || e.auto) break;
          if (p.type === 'ring') {
            this.addFx('burst', p.x, p.y, now, 380, T.ring);
            this.spark(p.x, p.y, 10, 520, 420, T.ring, 9, now);
            this.floats.spawn(p.x, p.y - 20, '+1', T.ring, now);
          } else if (p.type === 'coin') {
            this.addFx('burst', p.x, p.y, now, 320, T.coin);
            this.spark(p.x, p.y, 10, 480, 380, T.coin, 8, now);
            this.floats.spawn(p.x, p.y - 20, '+1', T.coin, now);
          }
          break;
        }
        case 'laserFired': {
          const x = e.col * 100 + 50;
          const y = e.row * 100 + 50;
          if (e.type !== 'laserV') this.addFx('beamH', x, y, now, 320, T.laser);
          if (e.type !== 'laserH') this.addFx('beamV', x, y, now, 320, T.laser);
          if (rm) break;
          this.spark(x, y, 12, 700, 340, T.laser, 9, now);
          this.shake.kick(3, now);
          break;
        }
        case 'bombExploded': {
          const x = e.col * 100 + 50;
          const y = e.row * 100 + 50;
          this.addFx('area', x, y, now, 220, 0xffffff);
          this.addFx('blast', x, y, now, 380, T.danger);
          if (rm) break;
          this.spark(x, y, 16, 900, 460, T.danger, 14, now);
          this.spark(x, y, 8, 500, 360, 0xffffff, 8, now);
          this.shake.kick(12, now);
          break;
        }
        case 'portalTravel':
          if (!rm) this.pendingPortals.push(e.pair);
          break;
        case 'boosted':
          if (!rm) this.pendingBallFx.push({ id: e.ballId, kind: 'boost' });
          break;
        case 'bonusBallSpawned':
          if (!rm) this.pendingBallFx.push({ id: e.ballId, kind: 'spawn' });
          break;
        case 'abilityActivated':
        case 'revived':
          this.addFx('flash', 0, 0, now, 340, T.accent);
          this.shake.kick(8, now);
          break;
        case 'coreSunk': {
          const c = e.golden ? T.coin : T.core;
          this.addFx('flash', 0, 0, now, 340, c);
          if (this.coreSpot.x >= 0) {
            this.implodeFx.x = this.coreSpot.x;
            this.implodeFx.y = this.coreSpot.y;
            this.implodeFx.color = c;
            this.implodeFx.start = now;
            if (!rm) this.spark(this.coreSpot.x, this.coreSpot.y, 16, 760, 480, c, 12, now);
          }
          this.shake.kick(10, now);
          break;
        }
        default:
          break;
      }
    }
  }

  private addFx(
    kind: Fx['kind'],
    x: number,
    y: number,
    start: number,
    ms: number,
    color = T.accent,
  ): void {
    if (this.fxList.length < 64) this.fxList.push({ kind, x, y, start, ms, color });
  }

  /** Transient effects: laser beams, bomb blasts, portal rings, flashes. */
  private drawFx(s: RunState): void {
    for (const pair of this.pendingPortals) {
      for (let i = 0; i < s.grid.length; i++) {
        const c = s.grid[i];
        if (c?.kind !== 'piece' || (c.type !== 'portalEntry' && c.type !== 'portalExit')) continue;
        if (c.pair !== pair) continue;
        const row = Math.floor(i / COLS) - s.offRows;
        this.addFx('ring', (i % COLS) * 100 + 50, row * 100 + 50, this.now, 240, T.portal);
      }
    }
    this.pendingPortals.length = 0;
    for (const p of this.pendingBallFx) {
      const b = s.balls.find((x) => x.id === p.id && x.alive);
      if (!b) continue;
      if (p.kind === 'boost') {
        this.addFx('burst', b.x, b.y, this.now, 300, T.accent);
        this.spark(b.x, b.y, 8, 420, 300, T.accent, 7, this.now);
      } else this.spark(b.x, b.y, 8, 380, 280, T.bonusBall, 7, this.now);
    }
    this.pendingBallFx.length = 0;
    const g = this.fx.clear();
    let w = 0;
    for (const f of this.fxList) {
      const t = (this.now - f.start) / f.ms;
      if (t >= 1 || t < 0) continue;
      this.fxList[w++] = f;
      const a = 1 - t;
      switch (f.kind) {
        case 'beamH': {
          const w = 44 * (0.6 + 0.4 * a);
          g.rect(0, f.y - w / 2, W, w).fill({ color: f.color, alpha: 0.28 * a });
          g.rect(0, f.y - 9, W, 18).fill({ color: f.color, alpha: 0.85 * a });
          g.rect(0, f.y - 3, W, 6).fill({ color: 0xffffff, alpha: a });
          break;
        }
        case 'beamV': {
          const w = 44 * (0.6 + 0.4 * a);
          g.rect(f.x - w / 2, 0, w, H).fill({ color: f.color, alpha: 0.28 * a });
          g.rect(f.x - 9, 0, 18, H).fill({ color: f.color, alpha: 0.85 * a });
          g.rect(f.x - 3, 0, 6, H).fill({ color: 0xffffff, alpha: a });
          break;
        }
        case 'burst': {
          const r = 24 + 56 * (1 - a * a);
          g.circle(f.x, f.y, r).stroke({ color: f.color, width: 10 * a, alpha: a });
          g.circle(f.x, f.y, r * 0.55).fill({ color: f.color, alpha: 0.25 * a });
          break;
        }
        case 'area':
          g.roundRect(f.x - 150, f.y - 150, 300, 300, 24).fill({ color: f.color, alpha: 0.6 * a });
          break;
        case 'blast': {
          const r = 60 + 110 * t;
          g.roundRect(f.x - r, f.y - r, 2 * r, 2 * r, 24).stroke({
            color: f.color,
            width: 10 * a,
            alpha: a,
          });
          break;
        }
        case 'ring':
          g.circle(f.x, f.y, 30 + 30 * t).stroke({ color: f.color, width: 6, alpha: a });
          break;
        case 'flash':
          g.rect(0, 0, W, H).fill({ color: f.color, alpha: 0.3 * a });
          break;
      }
    }
    this.fxList.length = w;
    const im = this.implodeFx;
    if (im.start >= 0) {
      const o = this.implodeOut;
      implode(this.now, im.start, this.motion.reduced, o);
      if (this.now - im.start >= IMPLODE_MS) im.start = -1;
      else {
        if (o.core > 0) {
          g.circle(im.x, im.y, 40 * o.core).fill({ color: im.color, alpha: 0.3 });
          g.circle(im.x, im.y, 13 * o.core + 4).fill({ color: 0xffffff, alpha: o.core });
        }
        g.circle(im.x, im.y, 30 + 220 * o.ring).stroke({
          color: im.color,
          width: 14 * o.alpha + 2,
          alpha: o.alpha,
        });
      }
    }
    this.sparks.each(this.now, (x, y, a, size, color) => {
      g.rect(x - size / 2, y - size / 2, size, size).fill({ color, alpha: a });
    });
    for (const t of this.floatViews) t.visible = false;
    this.floats.each(this.now, (x, y, a, text, color, i) => {
      const t = this.floatViews[i];
      if (!t) return;
      t.visible = true;
      t.text = text;
      t.tint = color;
      t.alpha = a;
      t.position.set(x, y);
    });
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
    this.shake.offset(now, this.shakeOut);
    this.board.pivot.set(-this.shakeOut.x, -this.shakeOut.y);
    this.pickups.y = dy;
    this.drawDanger(s, dy);
    this.drawBlocks(s);
    this.drawEntities(s, o);
    this.drawPickups(s);
    this.drawGhost(o.ghost);
    this.drawLastShot(s, o.lastShot ?? null);
    this.drawGuide(s, o.guide);
    this.drawBalls(s, o);
    this.drawFx(s);
    const grey = lossGrey(now, this.lostAt, s.phase, this.motion.reduced);
    if (grey > 0) {
      this.desat.reset();
      this.desat.saturate(-grey * 0.85, false);
      if (this.board.filters.length === 0) this.board.filters = [this.desat];
    } else if (this.board.filters.length > 0) {
      // A Continue revived the run: drop the grey (FX-17).
      this.lostAt = -1;
      this.board.filters = [];
    }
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
  }

  /** GDD §11 danger warning: everything that the next advance would lose on pulses red. */
  private drawDanger(s: RunState, dy: number): void {
    const under = this.dangerUnder.clear();
    const over = this.dangerOver.clear();
    const live = s.phase === 'AIMING' || s.phase === 'RESOLVING';
    if (!live || dangerColumns(s, this.dangerCols) === 0) return;
    const p = dangerPulse(this.now, this.motion.reduced);
    const y = (ROWS - 2) * 100;
    under.rect(0, y, W, H - y).fill({ color: T.danger, alpha: 0.1 + 0.16 * p });
    for (let x = 24; x <= W - 24; x += 14) under.circle(x, H - 100, 2.6);
    under.fill({ color: T.danger, alpha: 0.5 + 0.5 * p });
    for (const c of this.dangerCols)
      under
        .roundRect(c * 100 + 2, y + 2 + dy, 96, 96, 20)
        .fill({ color: T.danger, alpha: 0.6 * p });
    for (const c of this.dangerCols)
      over
        .roundRect(c * 100 + 1, y + 1 + dy, 98, 98, 20)
        .stroke({ color: T.danger, width: 6, alpha: 0.4 + 0.6 * p });
    over.roundRect(2, 2, W - 4, H - 4, 22).stroke({ color: T.danger, width: 8, alpha: 0.7 * p });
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
              fontFamily: GAME_FONT,
              fontSize: 40,
              fill: 0xffffff,
              fontWeight: 'bold',
            },
          }),
          key: '',
          seen: 0,
          color: T.steel,
          hitAt: Number.NEGATIVE_INFINITY,
        };
        v.label.anchor.set(0.5);
        v.g.pivot.set(46, 46);
        this.blocks.addChild(v.g);
        this.labels.addChild(v.label);
        this.blockViews.set(cell.id, v);
      }
      v.seen = this.frame;
      const x = col * 100 + 4;
      const y = row * 100 + 4;
      const key = `${cell.hp}|${cell.type}|${cell.shape}|${cell.moveDir ?? 0}`;
      if (v.key !== key) {
        v.key = key;
        drawBlock(v.g.clear(), cell);
        v.color = cell.type === 'steel' ? T.steel : (T.blockRamp[hpTier(cell.hp)] ?? T.steel);
        v.label.text = Number.isFinite(cell.hp) ? String(cell.hp) : '';
        v.label.tint = hpTextColor(T, hpTier(cell.hp));
      }
      // Hit pulse (GDD §11): scale about the block's center.
      const k = hitPulse(this.now, v.hitAt, this.motion.reduced);
      v.g.position.set(x + 46, y + 46);
      v.g.scale.set(k);
      v.label.scale.set((cell.shape === 'square' ? 1 : 0.75) * k);
      const lp = labelPos(cell);
      v.label.position.set(x + lp[0], y + lp[1]);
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
    // Squashing bumpers redraw every frame for their 60 ms (GDD §11).
    let sq = '';
    for (const [id, at] of this.squashes) {
      if (this.now - at >= SQUASH_MS) this.squashes.delete(id);
      else sq += `${id}@${Math.round(this.now - at)},`;
    }
    const key = `${s.turn}|${s.phase}|${s.launchX}|${s.nextLaunchX}|${s.ballCount}|${JSON.stringify(t)}|${o.dimTentative}|${entitySig(s)}|${sq}`;
    if (key === this.entityKey) return;
    this.entityKey = key;
    const g = this.entities.clear();
    for (let i = 0; i < s.grid.length; i++) {
      const cell = s.grid[i];
      if (!cell || cell.kind === 'empty' || cell.kind === 'block' || cell.kind === 'pickup')
        continue;
      const row = Math.floor(i / COLS) - s.offRows;
      if (row < 0) continue;
      const col = i % COLS;
      if (cell.kind === 'core') {
        this.coreSpot.x = col * 100 + 50;
        this.coreSpot.y = row * 100 + 50;
        this.coreSpot.golden = cell.golden;
      }
      if (cell.kind === 'piece' && cell.type === 'bumper') {
        const at = this.squashes.get(cell.id);
        squash(this.now, at ?? -1e9, this.motion.reduced, this.squashOut);
        drawPiece(g, 'bumper', row, col, undefined, 1, this.squashOut.sx, this.squashOut.sy);
        continue;
      }
      drawCellEntity(g, cell, row, col, 1);
    }
    if (t) {
      const alpha = o.dimTentative ? 0.35 : 0.75;
      if (t.type === 'portal') {
        const pair = s.pieces.nextPortalPair;
        drawPortal(g, t.entry.row, t.entry.col, true, pair, alpha);
        drawPortal(g, t.exit.row, t.exit.col, false, pair, alpha);
      } else
        drawPiece(g, t.type, t.at.row, t.at.col, t.type === 'mirror' ? t.dir : undefined, alpha);
    }
    const l = this.launch.clear();
    if (s.phase === 'AIMING') {
      drawBallSkin(l, s.launchX, LAUNCH_Y, R, this.skin, T.ball);
      this.launchLabel.text = `×${s.ballCount}`;
      // Beside the launch point, on the side with more room.
      const right = s.launchX < W - 140;
      this.launchLabel.anchor.set(right ? 0 : 1, 0.5);
      this.launchLabel.position.set(s.launchX + (right ? 24 : -24), LAUNCH_Y - 13);
      this.launchLabel.visible = true;
    } else {
      if (s.nextLaunchX !== null)
        l.circle(s.nextLaunchX, LAUNCH_Y, R).fill({ color: this.skin.fill ?? T.ball, alpha: 0.5 });
      this.launchLabel.visible = false;
    }
  }

  /**
   * Pickups breathe over a soft glow; lasers show faint dashed guides across their reach
   * (GDD §11). Redrawn every frame; also records each pickup's spot for collection bursts.
   */
  private drawPickups(s: RunState): void {
    const g = this.pickups.clear();
    this.pickupSpots.clear();
    const rm = this.motion.reduced;
    for (let i = 0; i < s.grid.length; i++) {
      const cell = s.grid[i];
      if (cell?.kind !== 'pickup') continue;
      const row = Math.floor(i / COLS) - s.offRows;
      if (row < 0) continue;
      const col = i % COLS;
      const cx = col * 100 + 50;
      const cy = row * 100 + 50;
      this.pickupSpots.set(cell.id, { x: cx, y: cy, type: cell.type });
      const k = breathe(this.now, cell.id, rm);
      if (cell.type === 'ring') {
        g.circle(cx, cy, 38 * k).fill({ color: T.ring, alpha: 0.16 });
        g.circle(cx, cy, 24 * k).stroke({ color: T.ring, width: 8 });
        g.rect(cx - 9 * k, cy - 2.5, 18 * k, 5).fill(T.ring);
        g.rect(cx - 2.5, cy - 9 * k, 5, 18 * k).fill(T.ring);
      } else if (cell.type === 'coin') {
        g.circle(cx, cy, 36 * k).fill({ color: T.coin, alpha: 0.16 });
        g.circle(cx, cy, 22 * k).fill(T.coin);
        g.circle(cx, cy, 13 * k).stroke({ color: shade(T.coin, 0.7), width: 3.5 });
        g.circle(cx - 7 * k, cy - 8 * k, 4 * k).fill({ color: 0xffffff, alpha: 0.7 });
      } else {
        const a = cell.firedThisTurn ? 0.45 : 1;
        // Reach guides: faint dashes across the whole row and/or column.
        if (cell.type !== 'laserV')
          for (let x = 10; x < W; x += 30) if (Math.abs(x + 9 - cx) > 44) g.rect(x, cy - 2, 18, 4);
        if (cell.type !== 'laserH')
          for (let y = 10; y < H; y += 30) if (Math.abs(y + 9 - cy) > 44) g.rect(cx - 2, y, 4, 18);
        g.fill({ color: T.laser, alpha: 0.22 * a });
        g.circle(cx, cy, 40 * k).fill({ color: T.laser, alpha: 0.16 * a });
        if (cell.type !== 'laserV') g.moveTo(cx - 38 * k, cy).lineTo(cx + 38 * k, cy);
        if (cell.type !== 'laserH') g.moveTo(cx, cy - 38 * k).lineTo(cx, cy + 38 * k);
        g.stroke({ color: T.laser, width: 7, alpha: a, cap: 'round' });
        const d = 17 * k;
        g.poly([cx, cy - d, cx + d, cy, cx, cy + d, cx - d, cy]).fill({ color: T.laser, alpha: a });
        g.poly([cx, cy - d / 2, cx + d / 2, cy, cx, cy + d / 2, cx - d / 2, cy]).fill({
          color: 0xffffff,
          alpha: 0.85 * a,
        });
      }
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

  /** RULE-TURN-08: the rewound shot as a still, faint red dotted path with its end ring. */
  private drawLastShot(s: RunState, p: AimPreview | null): void {
    const key = s.phase === 'AIMING' && p ? pathKey(p) : '';
    if (key === this.lastShotKey) return;
    this.lastShotKey = key;
    const g = this.lastShot.clear();
    if (!key || !p) return;
    const shape = guideDots(p.points, p.portalJumps, 0);
    for (const d of shape.dots)
      g.circle(d.x, d.y, d.r).fill({ color: T.danger, alpha: 0.45 * d.a });
    if (shape.end)
      g.circle(shape.end.x, shape.end.y, R).stroke({ color: T.danger, width: 3, alpha: 0.4 });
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

  private drawBalls(s: RunState, o: Overlay): void {
    const trail = o.trail;
    const alpha = o.alpha ?? 1;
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
        const at = trail ? trail.at(i, b, alpha, this.ballPos) : b;
        p.x = at.x;
        p.y = at.y;
        p.alpha = 1;
        // Skins keep their own colours; bonus balls lean toward the theme's bonus colour.
        const classic = this.skin.fill === null;
        const base = classic
          ? b.bonus
            ? T.bonusBall
            : T.ball
          : b.bonus
            ? mix(0xffffff, T.bonusBall, 0.45)
            : 0xffffff;
        // Booster: brighter and slightly bigger per bonus level (GDD §11).
        p.tint = b.damageBonus === 0 ? base : mix(base, 0xffffff, 0.3 * b.damageBonus);
        p.scaleX = p.scaleY = (R / 32) * (1 + 0.12 * b.damageBonus);
        // Art skins spin as they fly (not under Reduced motion); the Eyeball looks ahead.
        const sk = this.skin;
        p.rotation = sk.face
          ? Math.atan2(b.vy, b.vx)
          : sk.spin && !this.motion.reduced
            ? (this.now / 1000) * sk.spin * Math.PI * 2 + i * 1.3
            : 0;
      } else p.alpha = 0;
    }
    this.drawTrails(s, n);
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
      p.tint = this.skin.fill === null ? T.ball : 0xffffff;
      p.scaleX = p.scaleY = R / 32;
      p.rotation = 0;
      k++;
    }
  }

  /** Trails (GDD §13): fading dots at each live ball's recent positions (no allocation once warm). */
  private drawTrails(s: RunState, n: number): void {
    const def = this.trailDef;
    const len = this.perf ? 0 : def.length;
    this.trailBuf.ensure(n);
    const need = len === 0 ? 0 : n * len;
    while (this.trailParticles.length < need) {
      const p = new Particle({ texture: this.dotTex, anchorX: 0.5, anchorY: 0.5, alpha: 0 });
      this.trailParticles.push(p);
      this.trails.addParticle(p);
    }
    let used = 0;
    const c0 = def.color;
    const palette: readonly number[] | null =
      c0 === 'rainbow' ? RAINBOW : typeof c0 === 'object' ? c0 : null;
    const single =
      c0 === 'accent'
        ? T.accent
        : c0 === 'ball'
          ? (this.skin.fill ?? T.ball)
          : typeof c0 === 'number'
            ? c0
            : 0xffffff;
    const reduced = this.motion.reduced;
    const st = this.dotStyle;
    // Shapes read at board scale only a bit larger than the ball (Tech Spec §7.5).
    const unit = (R / 32) * (def.shape === 'dot' ? 1 : SHAPED_TRAIL_SCALE);
    for (let i = 0; i < n && len > 0; i++) {
      const p = this.particles[i];
      const b = s.balls[i];
      if (!p || !b?.alive || s.phase !== 'RESOLVING' || p.alpha === 0) {
        this.trailBuf.clear(i);
        continue;
      }
      // Keep the tail attached: take this frame's position first, then draw what's kept.
      this.trailBuf.push(i, p.x, p.y, len);
      const c = this.trailBuf.count(i);
      let px = p.x;
      let py = p.y;
      for (let k = 0; k < c; k++) {
        const d = this.trailParticles[used++];
        if (!d) break;
        trailStyle(def, k + 1, len, this.now, reduced, st);
        const x = this.trailBuf.x(i, k);
        const y = this.trailBuf.y(i, k);
        // Direction toward the ball (the newer neighbour), for sideways offsets and facing.
        let dx = px - x;
        let dy = py - y;
        const m = Math.sqrt(dx * dx + dy * dy);
        if (m > 0.001) {
          dx /= m;
          dy /= m;
        } else {
          dx = 1;
          dy = 0;
        }
        d.x = x - dy * st.side;
        d.y = y + dx * st.side;
        d.alpha = st.alpha;
        d.scaleX = d.scaleY = unit * st.scale;
        d.rotation = def.face ? Math.atan2(dy, dx) : st.rotation;
        d.tint = palette ? (palette[st.color % palette.length] ?? 0xffffff) : single;
        px = x;
        py = y;
      }
    }
    for (let i = n; i < this.particles.length; i++) this.trailBuf.clear(i);
    for (let i = used; i < this.trailParticles.length; i++) {
      const d = this.trailParticles[i];
      if (d) d.alpha = 0;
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

/** Shaped trails (shape ≠ dot) draw this much larger than plain dots. */
const SHAPED_TRAIL_SCALE = 1.5;

/** HP tier on a log scale (1, 2–3, 4–7, 8–15, 16–31, 32+), so a block's colour is stable. */
function hpTier(hp: number): number {
  return Math.min(5, Math.max(0, Math.floor(Math.log2(Math.max(1, hp)))));
}

/** Multiply an 0xRRGGBB colour's channels by k (clamped). */
function shade(c: number, k: number): number {
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return (ch((c >> 16) & 0xff) << 16) | (ch((c >> 8) & 0xff) << 8) | ch(c & 0xff);
}

/** Mix two 0xRRGGBB colours (k = 0 → a, 1 → b). */
function mix(a: number, b: number, k: number): number {
  const ch = (sh: number) => {
    const x = (a >> sh) & 0xff;
    const y = (b >> sh) & 0xff;
    return Math.round(x + (y - x) * Math.min(1, k)) << sh;
  };
  return ch(16) | ch(8) | ch(0);
}

/** A ball skin (GDD §13) at (x, y) with radius r; Classic uses `themeBall`. */
export function drawBallSkin(
  g: Graphics,
  x: number,
  y: number,
  r: number,
  skin: BallSkin,
  themeBall: number,
): void {
  const fill = skin.fill ?? themeBall;
  switch (skin.pattern) {
    case 'solid':
      g.circle(x, y, r).fill(fill);
      return;
    case 'ring':
      g.circle(x, y, r).fill(fill);
      g.circle(x, y, r * 0.55).fill(skin.second);
      return;
    case 'dot':
      g.circle(x, y, r).fill(fill);
      g.circle(x, y, r * 0.3).fill(skin.second);
      return;
    case 'half':
      g.circle(x, y, r).fill(fill);
      // Start the half at its own rim: without a moveTo, Pixi begins the arc from (0, 0).
      g.moveTo(x + r, y)
        .arc(x, y, r, 0, Math.PI)
        .closePath()
        .fill(skin.second);
      return;
    case 'halo':
      g.circle(x, y, r).fill(skin.second);
      g.circle(x, y, r * 0.72).fill(fill);
      return;
    case 'art':
      // The launch marker: a plain disc in the skin's main colour.
      g.circle(x, y, r).fill(fill);
      return;
  }
}

/** Triangle vertices in local block coordinates, right angle first (RULE-BLK-02). */
function triPoints(shape: BlockCell['shape']): number[] {
  const B = BLOCK;
  switch (shape) {
    case 'triNE':
      return [B, 0, B, B, 0, 0];
    case 'triNW':
      return [0, 0, 0, B, B, 0];
    case 'triSE':
      return [B, B, B, 0, 0, B];
    default:
      return [0, B, 0, 0, B, B];
  }
}

/** Where a block's HP label sits (triangles: toward the right angle, on the filled half). */
function labelPos(c: BlockCell): [number, number] {
  if (c.shape === 'square') return [BLOCK / 2, BLOCK / 2];
  const p = triPoints(c.shape);
  const cx = ((p[0] as number) * 2 + (p[2] as number) + (p[4] as number)) / 4;
  const cy = ((p[1] as number) * 2 + (p[3] as number) + (p[5] as number)) / 4;
  return [cx, cy];
}

/** One block in local coordinates (0..BLOCK), in the theme's block style, with its type marks. */
function drawBlock(g: Graphics, cell: BlockCell): void {
  const hp = cell.hp;
  const steel = cell.type === 'steel';
  const color = steel ? T.steel : (T.blockRamp[hpTier(hp)] ?? T.steel);
  if (cell.shape !== 'square') {
    const p = triPoints(cell.shape);
    if (T.blockStyle === 'origami') {
      // Two facets folded along the line from the right angle to the hypotenuse midpoint.
      const mx = ((p[2] as number) + (p[4] as number)) / 2;
      const my = ((p[3] as number) + (p[5] as number)) / 2;
      g.poly(p.map((v, i) => v + (i % 2 === 0 ? 3 : 7))).fill({
        color: T.shadow,
        alpha: T.shadowAlpha,
      });
      g.poly([p[0] as number, p[1] as number, p[2] as number, p[3] as number, mx, my]).fill(
        shade(color, 1.12),
      );
      g.poly([p[0] as number, p[1] as number, mx, my, p[4] as number, p[5] as number]).fill(
        shade(color, 0.8),
      );
      return;
    }
    g.poly(p.map((v, i) => (i % 2 === 1 ? v + 5 : v))).fill({
      color: T.shadow,
      alpha: T.shadowAlpha * 0.6,
    });
    g.poly(p).fill(color);
    return;
  }
  if (T.blockStyle === 'origami') {
    g.rect(3, 7, BLOCK, BLOCK).fill({ color: T.shadow, alpha: T.shadowAlpha });
    const ax = steel ? BLOCK / 2 : BLOCK * 0.42;
    const ay = steel ? BLOCK / 2 : BLOCK * 0.4;
    g.poly([0, 0, BLOCK, 0, ax, ay]).fill(shade(color, 1.18));
    g.poly([BLOCK, 0, BLOCK, BLOCK, ax, ay]).fill(shade(color, 0.86));
    g.poly([BLOCK, BLOCK, 0, BLOCK, ax, ay]).fill(shade(color, 0.7));
    g.poly([0, BLOCK, 0, 0, ax, ay]).fill(shade(color, 1.02));
    if (steel) g.rect(30, 30, 32, 32).fill(T.steelMark);
  } else {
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
  // Type marks in the HP text colour, so they keep the label's contrast on every ramp step.
  const mark = { color: hpTextColor(T, hpTier(hp)), alpha: 0.9 };
  switch (cell.type) {
    case 'bomb':
      // A bomb with a fuse in the top-right corner.
      g.circle(73, 21, 9).fill(mark);
      g.moveTo(79, 14)
        .lineTo(85, 7)
        .stroke({ ...mark, width: 3, cap: 'round' });
      return;
    case 'cluster':
      for (const x of [30, 46, 62]) g.circle(x, 77, 5).fill(mark);
      return;
    case 'moving': {
      // An arrow along the bottom edge, pointing the way it will move.
      const d = cell.moveDir ?? 1;
      const y = 79;
      g.moveTo(BLOCK / 2 - 14 * d, y)
        .lineTo(BLOCK / 2 + 8 * d, y)
        .stroke({ ...mark, width: 4, cap: 'round' });
      g.poly([BLOCK / 2 + 16 * d, y, BLOCK / 2 + 6 * d, y - 7, BLOCK / 2 + 6 * d, y + 7]).fill(
        mark,
      );
      return;
    }
    default:
      return;
  }
}

function drawCellEntity(g: Graphics, cell: Cell, row: number, col: number, alpha: number): void {
  const cx = col * 100 + 50;
  const cy = row * 100 + 50;
  if (cell.kind === 'core') {
    const c = cell.golden ? T.coin : T.core;
    g.circle(cx, cy, 40).fill({ color: c, alpha: 0.18 });
    g.circle(cx, cy, 28).stroke({ color: c, width: 5 });
    g.circle(cx, cy, 13).fill(c);
  } else if (cell.kind === 'piece') {
    if (cell.type === 'mirror') drawPiece(g, 'mirror', row, col, cell.dir, alpha);
    else if (cell.type === 'portalEntry' || cell.type === 'portalExit')
      drawPortal(g, row, col, cell.type === 'portalEntry', cell.pair, alpha);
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
  sx = 1,
  sy = 1,
): void {
  const x0 = col * 100;
  const y0 = row * 100;
  const cx = x0 + 50;
  const cy = y0 + 50;
  switch (type) {
    case 'bumper':
      if (sx === 1 && sy === 1) {
        g.circle(cx, cy + 4, 31).fill({ color: T.shadow, alpha: T.shadowAlpha * 0.6 * alpha });
        g.circle(cx, cy, 31).fill({ color: T.bumper, alpha });
        g.circle(cx, cy, 11).fill({ color: T.board, alpha });
        return;
      }
      g.ellipse(cx, cy + 4, 31 * sx, 31 * sy).fill({
        color: T.shadow,
        alpha: T.shadowAlpha * 0.6 * alpha,
      });
      g.ellipse(cx, cy, 31 * sx, 31 * sy).fill({ color: T.bumper, alpha });
      g.ellipse(cx, cy, 11 * sx, 11 * sy).fill({ color: T.board, alpha });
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

/**
 * Portal: the entry is a filled swirl (balls go in), the exit a hollow ring with an outward
 * arrowhead (balls come out). Dots under it (1–4) tell pairs apart without relying on colour.
 */
function drawPortal(
  g: Graphics,
  row: number,
  col: number,
  entry: boolean,
  pair: number,
  alpha: number,
): void {
  const cx = col * 100 + 50;
  const cy = row * 100 + 46;
  g.ellipse(cx, cy, 32, 20).stroke({ color: T.portal, width: 7, alpha });
  if (entry) {
    g.ellipse(cx, cy, 20, 11).fill({ color: T.portal, alpha: alpha * 0.55 });
    g.ellipse(cx, cy, 9, 5).fill({ color: T.portal, alpha });
  } else {
    g.poly([cx, cy - 15, cx + 9, cy - 3, cx - 9, cy - 3]).fill({ color: T.portal, alpha });
  }
  const n = ((pair - 1) % 4) + 1;
  for (let i = 0; i < n; i++)
    g.circle(cx + (i - (n - 1) / 2) * 12, cy + 34, 4).fill({ color: T.portal, alpha });
}
