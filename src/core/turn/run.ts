// The Run: planning, firing, ticking (Tech Spec §2, §4.5, §5).
import {
  ABILITY_CHARGE_PER_BALL,
  AIM_GUIDE_STUB,
  BALL_POOL_CHUNK,
  BALL_SPEED_PER_TICK as SPEED,
  COLS,
  ENDLESS_START_LAUNCH_X,
  LAUNCH_INTERVAL_TICKS,
  LAUNCH_Y,
  RECALL_AVAILABLE_TICK,
  ROWS,
  SUBSTEPS,
  TURN_HARD_CAP_TICK,
  ENDLESS_SPAWN_ROW,
  ENDLESS_DIFFICULTY,
  PIERCE_DAMAGE,
  MAX_ABILITY_BUYS,
  POWER_SHOT_DAMAGE,
  SHOCKWAVE_ROWS,
  LAUNCH_X_MAX,
  LAUNCH_X_MIN,
  SNAPSHOT_MAX_BALLS,
} from '../balance';
import { parseCell, snapshotCode } from '../board/codes';
import { levelLayout, starsFor } from '../board/level';
import { EMPTY } from '../board/grid';
import { GridView } from '../board/view';
import { spawnRow } from '../board/spawn';
import { EventBuffer } from '../events';
import { hashState } from '../hash';
import { normalize, type Vec2 } from '../math/vec2';
import { isValidAim } from '../physics/launch';
import { newStepInfo, substep, type PhysicsHost } from '../physics/substep';
import { ExplosionQueue, meterCap, processExplosions, shockwave } from '../physics/effects';
import { seedRng, type RngState } from '../rng';
import {
  PIECE_CODE,
  SnapshotError,
  type AimPreview,
  type AbilityError,
  type Ball,
  type Cell,
  type Cellref,
  type FireError,
  type PieceType,
  type PlaceError,
  type Placement,
  type GameEvent,
  type LevelDef,
  type Result,
  type ReviveError,
  type Run,
  type RunConfig,
  type RunSnapshot,
  type RunState,
} from '../types';
import { endTurn, reviveTurn } from './endTurn';
import { advanceQueue, fillQueue } from './pieces';
import { speedFor } from './speed';

const AIM_PREVIEW_CAP = 2000;
const OK: Result<void, never> = Object.freeze({ ok: true, value: undefined });

function err<E>(error: E): Result<void, E> {
  return { ok: false, error };
}

function newBall(): Ball {
  return {
    id: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    bonus: false,
    alive: false,
    damageBonus: 0,
    insideTriggers: [],
    insidePierce: [],
    // Pre-sized so a flight writes into them without growing (CLAUDE.md #4).
    splitUsed: [0, 0, 0, 0, 0, 0, 0, 0],
    splitN: 0,
    portalsUsed: [0, 0, 0, 0, 0, 0, 0, 0],
    portalN: 0,
  };
}

interface InitialBoard {
  grid: Cell[];
  offRows: number;
  turn: number;
  ballCount: number;
  launchX: number;
  rngBoard: RngState;
  rngPieces: RngState;
  nextEntityId: number;
}

function initialState(b: InitialBoard): RunState {
  return {
    phase: 'AIMING',
    loseReason: null,
    turn: b.turn,
    ballCount: b.ballCount,
    ballsGainedThisTurn: 0,
    launchX: b.launchX,
    nextLaunchX: null,
    turnTick: 0,
    ballsToLaunch: 0,
    launchCooldown: 0,
    aimDir: null,
    balls: [],
    grid: b.grid,
    offRows: b.offRows,
    meter: { charge: 0 },
    meterFullEmitted: false,
    pendingAbility: null,
    activeShot: { damage: 1, pierce: false },
    splitGains: [],
    abilityBuys: 0,
    revives: 0,
    turbo: false,
    pieces: {
      queue: [],
      bag: [],
      bagPos: 0,
      levelRemaining: [],
      tentative: null,
      nextPortalPair: 1,
    },
    rngBoard: b.rngBoard,
    rngPieces: b.rngPieces,
    coinsThisRun: 0,
    stats: { blocksDestroyed: 0, damageDealt: 0, piecesPlaced: 0 },
    nextEntityId: b.nextEntityId,
  };
}

/** Rows 0–10 (Endless: 1–10, RULE-END-02), cols 0–8 (RULE-PC-02). */
function placeable(c: Cellref, minRow: number): boolean {
  return (
    Number.isInteger(c.row) &&
    Number.isInteger(c.col) &&
    c.row >= minRow &&
    c.row <= ROWS - 2 &&
    c.col >= 0 &&
    c.col < COLS
  );
}

function clonePlacement(p: Placement): Placement {
  if (p.type === 'portal') return { type: 'portal', entry: { ...p.entry }, exit: { ...p.exit } };
  if (p.type === 'mirror') return { type: 'mirror', at: { ...p.at }, dir: p.dir };
  return { type: p.type, at: { ...p.at } };
}

/** Deal the starting queue: endless from the bag, levels from their list (Tech Spec §5.6). */
function dealStartQueue(cfg: RunConfig, s: RunState): void {
  if (cfg.mode.kind === 'endless') {
    fillQueue(s.pieces, s.turn, s.rngPieces);
    return;
  }
  const all = cfg.mode.level.pieces.map((c) => PIECE_CODE[c]);
  s.pieces.queue = all.slice(0, 3);
  s.pieces.levelRemaining = all.slice(3);
}

/** Worst-case balls this turn: ballCount × (1 + 2 × splitters) + 2 × clusters (Tech Spec §6.4). */
function poolNeed(s: RunState): number {
  let splitters = 0;
  let clusters = 0;
  for (let i = s.offRows * COLS; i < s.grid.length; i++) {
    const c = s.grid[i] as Cell;
    if (c.kind === 'piece' && c.type === 'splitter') splitters++;
    else if (c.kind === 'block' && c.type === 'cluster') clusters++;
  }
  return s.ballCount * (1 + 2 * splitters) + 2 * clusters;
}

/** rngPieces seed (DET-07, Tech Spec §3). */
function piecesSeed(seed: number): number {
  return (seed ^ 0x9e3779b9) >>> 0;
}

class RunImpl implements Run, PhysicsHost {
  readonly events = new EventBuffer();
  readonly explosions = new ExplosionQueue();
  /** Pool slots handed out this turn (slot order = id order, Tech Spec §6.4). */
  private slotsUsed = 0;
  private aliveCount = 0;
  private readonly info = newStepInfo();
  private readonly ghost = newBall();
  readonly view = new GridView();

  constructor(
    readonly config: RunConfig,
    readonly state: RunState,
  ) {}

  onBallGone(): void {
    this.aliveCount--;
  }

  /** RULE-CORE-02: remove every ball, launch no more, WON (Tech Spec §5.3). */
  sinkCore(ballId: number): void {
    const s = this.state;
    const balls = s.balls;
    for (let i = 0; i < this.slotsUsed; i++) (balls[i] as Ball).alive = false;
    this.aliveCount = 0;
    s.ballsToLaunch = 0;
    s.phase = 'WON';
    this.events.coreSunk(ballId, false);
    const mode = this.config.mode;
    const stars = mode.kind === 'level' ? starsFor(mode.level, s.turn) : 1;
    this.events.won(s.turn, stars);
  }

  // ---- pool -------------------------------------------------------------------------------

  private resetPool(): void {
    const balls = this.state.balls;
    for (let i = 0; i < this.slotsUsed; i++) (balls[i] as Ball).alive = false;
    this.slotsUsed = 0;
    this.aliveCount = 0;
  }

  /** Grow the pool (chunks of 64) to hold `n` balls. Only outside tick(). */
  ensureCapacity(n: number): void {
    const balls = this.state.balls;
    while (balls.length < n) for (let i = 0; i < BALL_POOL_CHUNK; i++) balls.push(newBall());
  }

  spawnBall(x: number, y: number, vx: number, vy: number, bonus: boolean): Ball {
    const b = this.state.balls[this.slotsUsed];
    if (b === undefined) throw new Error('ball pool exhausted inside a turn');
    this.slotsUsed++;
    this.aliveCount++;
    b.id = this.state.nextEntityId++;
    b.x = x;
    b.y = y;
    b.vx = vx;
    b.vy = vy;
    b.bonus = bonus;
    b.alive = true;
    b.damageBonus = 0;
    b.insideTriggers.length = 0;
    b.insidePierce.length = 0;
    b.splitN = 0;
    b.portalN = 0;
    return b;
  }

  /** Enter RESOLVING with nothing to launch (test hooks). */
  beginResolving(): void {
    const s = this.state;
    if (s.phase !== 'AIMING') return;
    this.resetPool();
    s.ballsToLaunch = 0;
    s.launchCooldown = 0;
    s.turnTick = 0;
    s.nextLaunchX = null;
    s.phase = 'RESOLVING';
  }

  // ---- planning ------------------------------------------------------------------------------

  pieceQueue(): readonly PieceType[] {
    return this.state.pieces.queue;
  }

  setPlacement(p: Placement): Result<void, PlaceError> {
    const s = this.state;
    if (s.phase !== 'AIMING') return err('WRONG_PHASE');
    const active = s.pieces.queue[0];
    if (active === undefined) return err('NO_PIECE');
    if (p.type !== active) return err('TYPE_MISMATCH');
    const cells = p.type === 'portal' ? [p.entry, p.exit] : [p.at];
    const minRow = this.config.mode.kind === 'endless' ? ENDLESS_SPAWN_ROW : 0;
    for (const c of cells) if (!placeable(c, minRow)) return err('OUT_OF_RANGE');
    for (const c of cells) {
      if ((s.grid[(c.row + s.offRows) * COLS + c.col] as Cell).kind !== 'empty')
        return err('CELL_OCCUPIED');
    }
    if (p.type === 'portal' && p.entry.row === p.exit.row && p.entry.col === p.exit.col)
      return err('SAME_CELL');
    const copy = clonePlacement(p);
    s.pieces.tentative = copy;
    this.view.set(copy, s.pieces.nextPortalPair);
    return OK;
  }

  clearPlacement(): void {
    if (this.state.phase !== 'AIMING') return;
    this.state.pieces.tentative = null;
    this.view.set(null);
  }

  /** fire() step 1: write the tentative placement into the grid (Tech Spec §5.2). */
  private commitPlacement(): void {
    const s = this.state;
    const p = s.pieces.tentative;
    if (p === null) return;
    const at = (c: Cellref): number => (c.row + s.offRows) * COLS + c.col;
    const ids: number[] = [];
    if (p.type === 'portal') {
      const pair = s.pieces.nextPortalPair++;
      const entry = s.nextEntityId++;
      const exit = s.nextEntityId++;
      s.grid[at(p.entry)] = { kind: 'piece', id: entry, type: 'portalEntry', pair };
      s.grid[at(p.exit)] = { kind: 'piece', id: exit, type: 'portalExit', pair };
      ids.push(entry, exit);
    } else {
      const id = s.nextEntityId++;
      s.grid[at(p.at)] =
        p.type === 'mirror'
          ? { kind: 'piece', id, type: 'mirror', dir: p.dir }
          : { kind: 'piece', id, type: p.type };
      ids.push(id);
    }
    s.pieces.tentative = null;
    this.view.set(null);
    this.events.pieceCommitted(p, ids);
    s.stats.piecesPlaced++;
    advanceQueue(s.pieces, this.config.mode.kind === 'endless', s.turn, s.rngPieces);
  }

  aimPreview(dir: Vec2, mode: 'short' | 'long'): AimPreview | null {
    const s = this.state;
    if (s.phase !== 'AIMING' || !isValidAim(dir)) return null;
    const n = normalize(dir) as Vec2;
    const g = this.ghost;
    g.x = s.launchX;
    g.y = LAUNCH_Y;
    g.vx = n.x * SPEED;
    g.vy = n.y * SPEED;
    g.alive = true;
    g.insideTriggers.length = 0;
    g.portalN = 0;
    const points: Vec2[] = [{ x: g.x, y: g.y }];
    const portalJumps: number[] = [];
    const info = this.info;
    let contacts = 0;
    for (let i = 0; i < AIM_PREVIEW_CAP; i++) {
      substep(this, g, true, info);
      if (info.jumped && !info.bounced) {
        points.push({ x: info.jx, y: info.jy });
        portalJumps.push(points.length);
        points.push({ x: g.x, y: g.y });
      }
      if (info.bounced) {
        points.push({ x: info.bx, y: info.by });
        contacts++;
        if (mode === 'short') {
          const k = AIM_GUIDE_STUB / SPEED;
          points.push({ x: info.bx + g.vx * k, y: info.by + g.vy * k });
          break;
        }
        if (contacts === 2) break;
      }
      if (info.jumped && info.bounced) {
        points.push({ x: info.jx, y: info.jy });
        portalJumps.push(points.length);
        points.push({ x: g.x, y: g.y });
      }
      if (info.landed) {
        points.push({ x: g.x, y: g.y });
        break;
      }
    }
    return { points, portalJumps };
  }

  fire(dir: Vec2): Result<void, FireError> {
    const s = this.state;
    if (s.phase !== 'AIMING') return err('WRONG_PHASE');
    if (!isValidAim(dir)) return err('INVALID_AIM');
    const n = normalize(dir) as Vec2;
    this.commitPlacement();
    this.resetPool();
    this.ensureCapacity(poolNeed(s));
    s.aimDir = n;
    s.ballsToLaunch = s.ballCount;
    s.launchCooldown = 0;
    s.turnTick = 0;
    s.nextLaunchX = null;
    s.activeShot.damage =
      s.pendingAbility === 'powerShot'
        ? POWER_SHOT_DAMAGE
        : s.pendingAbility === 'pierce'
          ? PIERCE_DAMAGE
          : 1;
    s.activeShot.pierce = s.pendingAbility === 'pierce';
    s.pendingAbility = null;
    s.splitGains.length = 0;
    s.phase = 'RESOLVING';
    return OK;
  }

  activateAbility(o?: { bought?: boolean }): Result<void, AbilityError> {
    const s = this.state;
    const bought = o?.bought === true;
    if (s.phase !== 'AIMING') return err('WRONG_PHASE');
    if (s.pendingAbility !== null) return err('ALREADY_ARMED');
    if (!bought && s.meter.charge < meterCap(s)) return err('NOT_CHARGED');
    if (bought && s.abilityBuys >= MAX_ABILITY_BUYS) return err('BUY_LIMIT');
    const id = this.config.ability;
    this.events.abilityActivated(id);
    if (id === 'shockwave') shockwave(this, 'shockwave', SHOCKWAVE_ROWS);
    else s.pendingAbility = id;
    if (bought) s.abilityBuys++;
    else {
      s.meter.charge = 0;
      s.meterFullEmitted = false;
    }
    return OK;
  }

  revive(): Result<void, ReviveError> {
    const s = this.state;
    if (s.phase !== 'LOST') return err('WRONG_PHASE');
    if (this.config.mode.kind !== 'endless') return err('NOT_ENDLESS');
    reviveTurn(this);
    return OK;
  }

  // ---- resolving -----------------------------------------------------------------------------

  tick(): void {
    const s = this.state;
    if (s.phase !== 'RESOLVING') return;

    if (s.ballsToLaunch > 0 && s.launchCooldown === 0 && s.aimDir !== null) {
      const b = this.spawnBall(s.launchX, LAUNCH_Y, s.aimDir.x * SPEED, s.aimDir.y * SPEED, false);
      this.events.ballLaunched(b.id);
      s.ballsToLaunch--;
      s.launchCooldown = LAUNCH_INTERVAL_TICKS;
    }
    if (s.launchCooldown > 0) s.launchCooldown--;

    const balls = s.balls;
    const info = this.info;
    for (let step = 0; step < SUBSTEPS; step++) {
      const n = this.slotsUsed;
      for (let i = 0; i < n; i++) {
        const b = balls[i] as Ball;
        if (b.alive) substep(this, b, false, info);
        if ((s.phase as RunState['phase']) === 'WON') return; // the Core was sunk (COR-01)
      }
      processExplosions(this);
    }

    s.turnTick++;
    if (s.turnTick >= TURN_HARD_CAP_TICK) {
      this.recallInternal();
      return;
    }
    if (s.ballsToLaunch === 0 && this.aliveCount === 0) endTurn(this, false);
  }

  private recallInternal(): void {
    const balls = this.state.balls;
    for (let i = 0; i < this.slotsUsed; i++) (balls[i] as Ball).alive = false;
    this.aliveCount = 0;
    this.state.ballsToLaunch = 0;
    endTurn(this, true);
  }

  recall(): Result<void, 'NOT_AVAILABLE'> {
    const s = this.state;
    if (s.phase !== 'RESOLVING' || s.turnTick < RECALL_AVAILABLE_TICK) return err('NOT_AVAILABLE');
    this.recallInternal();
    return OK;
  }

  setTurbo(on: boolean): void {
    if (this.state.phase === 'RESOLVING') this.state.turbo = on;
  }

  speedMultiplier(): 1 | 2 | 3 | 4 {
    return speedFor(this.state.turnTick, this.state.turbo);
  }

  // ---- plumbing ------------------------------------------------------------------------------

  drainEvents(out: GameEvent[]): number {
    return this.events.drain(out);
  }

  snapshot(): RunSnapshot {
    const s = this.state;
    if (s.phase !== 'AIMING') throw new SnapshotError('WRONG_PHASE');
    const p = s.pieces;
    const mode = this.config.mode;
    return {
      v: 3,
      config:
        mode.kind === 'level'
          ? { mode: 'level', levelId: mode.level.id }
          : mode.difficulty === undefined || mode.difficulty === 'easy'
            ? { mode: 'endless' }
            : { mode: 'endless', difficulty: mode.difficulty },
      seed: this.config.seed,
      ability: this.config.ability,
      turn: s.turn,
      ballCount: s.ballCount,
      launchX: s.launchX,
      offRows: s.offRows,
      grid: s.grid.map(snapshotCode),
      meter: s.meter.charge,
      pendingAbility: s.pendingAbility,
      pieces: {
        queue: p.queue.slice(),
        bag: p.bag.slice(),
        bagPos: p.bagPos,
        levelRemaining: p.levelRemaining.slice(),
        nextPortalPair: p.nextPortalPair,
      },
      rngBoard: [...s.rngBoard],
      rngPieces: [...s.rngPieces],
      coinsThisRun: s.coinsThisRun,
      stats: { ...s.stats },
      abilityBuys: s.abilityBuys,
      revives: s.revives,
      nextEntityId: s.nextEntityId,
      hash: hashState(this.config, s, false),
    };
  }
}

/**
 * Start a run: Endless (RULE-END-01, difficulty RULE-END-05) or a level (RULE-LVL-01, Tech Spec §9).
 * Endless pre-fills `rows` rows for turns (turn − rows + 1 … turn), oldest lowest, in that order.
 */
export function createRun(cfg: RunConfig): Run {
  if (cfg.mode.kind === 'level') return createLevelRun(cfg, cfg.mode.level);
  const d = cfg.mode.difficulty ?? 'easy';
  const start = ENDLESS_DIFFICULTY[d];
  const mode: RunConfig['mode'] =
    d === 'easy' ? { kind: 'endless' } : { kind: 'endless', difficulty: d };
  const rngBoard = seedRng(cfg.seed);
  const grid: Cell[] = Array.from({ length: ROWS * COLS }, () => EMPTY);
  let nextEntityId = 1;
  for (let t = start.turn - start.rows + 1; t <= start.turn; t++) {
    const row = ENDLESS_SPAWN_ROW + start.turn - t;
    nextEntityId = spawnRow(t, rngBoard, grid, row * COLS, nextEntityId);
  }
  return withStartQueue(
    { ...cfg, mode },
    initialState({
      grid,
      offRows: 0,
      turn: start.turn,
      ballCount: start.balls,
      launchX: ENDLESS_START_LAUNCH_X,
      rngBoard,
      rngPieces: seedRng(piecesSeed(cfg.seed)),
      nextEntityId,
    }),
  );
}

/** Level start: the layout (ids row-major from 1), level balls, launchX 450, turn 1. */
function createLevelRun(cfg: RunConfig, level: LevelDef): Run {
  const { codes, offRows } = levelLayout(level);
  const { grid, nextId } = parseGrid(codes, 1);
  const state = initialState({
    grid,
    offRows,
    turn: 1,
    ballCount: level.balls,
    launchX: ENDLESS_START_LAUNCH_X,
    rngBoard: seedRng(cfg.seed),
    rngPieces: seedRng(piecesSeed(cfg.seed)),
    nextEntityId: nextId,
  });
  state.pieces.nextPortalPair = firstFreePair(grid);
  return withStartQueue({ ...cfg }, state);
}

/** Placed portals are numbered after any pre-placed pair (RULE-PC-13). */
function firstFreePair(grid: readonly Cell[]): number {
  let max = 0;
  for (const c of grid)
    if (c.kind === 'piece' && (c.type === 'portalEntry' || c.type === 'portalExit'))
      max = Math.max(max, c.pair);
  return max + 1;
}

/** Parse grid codes; codes without "#id" get ids row-major from `firstId`. */
function parseGrid(codes: readonly string[], firstId: number): { grid: Cell[]; nextId: number } {
  const grid: Cell[] = [];
  let maxId = firstId - 1;
  let auto = firstId;
  for (const code of codes) {
    const { cell, hasId } = parseCell(code);
    if (cell.kind !== 'empty') {
      if (!hasId) cell.id = auto++;
      if (cell.id > maxId) maxId = cell.id;
    }
    grid.push(cell);
  }
  return { grid, nextId: Math.max(auto, maxId + 1) };
}

function withStartQueue(cfg: RunConfig, state: RunState): RunImpl {
  dealStartQueue(cfg, state);
  return new RunImpl(cfg, state);
}

const PIECES: readonly string[] = ['bumper', 'mirror', 'booster', 'portal', 'splitter'];
const ABILITIES: readonly string[] = ['powerShot', 'shockwave', 'pierce'];

const isCount = (n: unknown, min = 0): boolean =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= min;
const isU32 = (n: unknown): boolean => isCount(n) && (n as number) <= 0xffffffff;
const isRng = (r: unknown): boolean => Array.isArray(r) && r.length === 4 && r.every(isU32);
const isPieces = (a: unknown): boolean =>
  Array.isArray(a) && a.every((p) => typeof p === 'string' && PIECES.includes(p));

/**
 * Range checks before a snapshot is trusted (Tech Spec §6.1). The hash catches accidents, not
 * edits, so every field that sizes memory or indexes the board is checked here: RANGE otherwise.
 */
function checkRanges(snap: RunSnapshot, grid: readonly Cell[]): void {
  const p = snap.pieces;
  let maxId = 0;
  let maxPair = 0;
  const ids = new Set<number>();
  for (const c of grid) {
    if (c.kind === 'empty') continue;
    if (!isCount(c.id, 1) || ids.has(c.id)) throw new SnapshotError('RANGE');
    ids.add(c.id);
    maxId = Math.max(maxId, c.id);
    if (c.kind === 'piece' && (c.type === 'portalEntry' || c.type === 'portalExit'))
      maxPair = Math.max(maxPair, c.pair);
  }
  const ok =
    isCount(snap.offRows) &&
    isU32(snap.seed) &&
    ABILITIES.includes(snap.ability) &&
    isCount(snap.turn, 1) &&
    isCount(snap.ballCount, 1) &&
    snap.ballCount <= SNAPSHOT_MAX_BALLS &&
    typeof snap.launchX === 'number' &&
    snap.launchX >= LAUNCH_X_MIN &&
    snap.launchX <= LAUNCH_X_MAX &&
    typeof snap.meter === 'number' &&
    snap.meter >= 0 &&
    snap.meter <= ABILITY_CHARGE_PER_BALL * snap.ballCount &&
    (snap.pendingAbility === null ||
      (snap.pendingAbility === snap.ability && snap.ability !== 'shockwave')) &&
    isPieces(p.queue) &&
    isPieces(p.bag) &&
    isPieces(p.levelRemaining) &&
    isCount(p.bagPos) &&
    p.bagPos <= p.bag.length &&
    isCount(p.nextPortalPair, maxPair + 1) &&
    isCount(snap.nextEntityId, maxId + 1) &&
    isRng(snap.rngBoard) &&
    isRng(snap.rngPieces) &&
    isCount(snap.coinsThisRun) &&
    isCount(snap.abilityBuys) &&
    isCount(snap.revives) &&
    isCount(snap.stats.blocksDestroyed) &&
    isCount(snap.stats.damageDealt) &&
    isCount(snap.stats.piecesPlaced);
  if (!ok) throw new SnapshotError('RANGE');
}

/** Level content lookup for restoring level snapshots (the core bundles no levels). */
export type LevelLookup = (id: number) => LevelDef | undefined;

export function restoreRun(snap: RunSnapshot, levels?: LevelLookup): Run {
  if ((snap.v as number) !== 3) throw new SnapshotError('VERSION');
  let level: LevelDef | undefined;
  if (snap.config.mode === 'level') {
    level = levels?.(snap.config.levelId);
    if (level?.id !== snap.config.levelId) throw new SnapshotError('UNKNOWN_LEVEL');
  }
  if (snap.grid.length !== (ROWS + snap.offRows) * COLS) throw new SnapshotError('VERSION');
  const { grid } = parseGrid(snap.grid, 1);
  checkRanges(snap, grid);
  const state = initialState({
    grid,
    offRows: snap.offRows,
    turn: snap.turn,
    ballCount: snap.ballCount,
    launchX: snap.launchX,
    rngBoard: [...snap.rngBoard],
    rngPieces: [...snap.rngPieces],
    nextEntityId: snap.nextEntityId,
  });
  state.meter.charge = snap.meter;
  state.meterFullEmitted = snap.meter >= meterCap(state);
  state.pendingAbility = snap.pendingAbility;
  state.pieces.queue = snap.pieces.queue.slice();
  state.pieces.bag = snap.pieces.bag.slice();
  state.pieces.bagPos = snap.pieces.bagPos;
  state.pieces.levelRemaining = snap.pieces.levelRemaining.slice();
  state.pieces.nextPortalPair = snap.pieces.nextPortalPair;
  state.coinsThisRun = snap.coinsThisRun;
  state.stats = { ...snap.stats };
  state.abilityBuys = snap.abilityBuys;
  state.revives = snap.revives;
  const cfg = snap.config;
  const endless: RunConfig['mode'] =
    cfg.mode === 'endless' && cfg.difficulty !== undefined
      ? { kind: 'endless', difficulty: cfg.difficulty }
      : { kind: 'endless' };
  const run = new RunImpl(
    {
      mode: level === undefined ? endless : { kind: 'level', level },
      seed: snap.seed,
      ability: snap.ability,
    },
    state,
  );
  if (hashState(run.config, run.state, false) !== snap.hash)
    throw new SnapshotError('HASH_MISMATCH');
  return run;
}

// ---- test hooks (Test Plan §3; tree-shaken from the app, E2E-09) --------------------------------

export interface BallInit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  bonus?: boolean;
}

function impl(run: Run): RunImpl {
  if (!(run instanceof RunImpl)) throw new Error('not a core Run');
  return run;
}

export const __testing = {
  /** Build a run from cell-code rows (top row = logical row −offRows). */
  fromRows(
    cfg: RunConfig,
    o: {
      rows: readonly (readonly string[])[];
      offRows: number;
      ballCount: number;
      launchX: number;
      turn: number;
    },
  ): Run {
    const total = ROWS + o.offRows;
    if (o.rows.length > total) throw new Error(`at most ${total} rows`);
    const codes: string[] = [];
    for (let r = 0; r < total; r++) {
      const row = o.rows[r];
      if (row === undefined) {
        for (let c = 0; c < COLS; c++) codes.push('.');
        continue;
      }
      if (row.length !== COLS) throw new Error(`row ${r - o.offRows} must have ${COLS} cells`);
      codes.push(...row);
    }
    const { grid, nextId } = parseGrid(codes, 1);
    const state = initialState({
      grid,
      offRows: o.offRows,
      turn: o.turn,
      ballCount: o.ballCount,
      launchX: o.launchX,
      rngBoard: seedRng(cfg.seed),
      rngPieces: seedRng(piecesSeed(cfg.seed)),
      nextEntityId: nextId,
    });
    state.pieces.nextPortalPair = firstFreePair(grid);
    return withStartQueue({ ...cfg }, state);
  },

  /** Put a ball in flight with exact state; enters RESOLVING (nothing left to launch) if AIMING. */
  placeBall(run: Run, b: BallInit): Ball {
    const r = impl(run);
    r.beginResolving();
    let used = 0;
    for (const x of r.state.balls) if (x.id !== 0 || x.alive) used++;
    r.ensureCapacity(used + 1);
    return r.spawnBall(b.x, b.y, b.vx, b.vy, b.bonus === true);
  },

  /** Replace the visible piece queue (validation tests: NO_PIECE, SAME_CELL, M4 types). */
  setQueue(run: Run, queue: readonly PieceType[]): void {
    const r = impl(run);
    r.state.pieces.queue = queue.slice();
    r.clearPlacement();
  },

  /** Jump the turn clock. */
  setTurnTick(run: Run, t: number): void {
    impl(run).state.turnTick = t;
  },

  /** Restart the turn with exactly these balls in flight (benchmarks). */
  resetBalls(run: Run, init: readonly BallInit[]): void {
    const r = impl(run);
    r.state.phase = 'AIMING';
    r.beginResolving();
    r.ensureCapacity(init.length);
    for (const b of init) r.spawnBall(b.x, b.y, b.vx, b.vy, b.bonus === true);
  },
};
