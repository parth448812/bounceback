// Core contract types (Tech Spec §2). Changing a signature means updating the Tech Spec first.
import type { RngState } from './rng';
import type { Vec2 } from './math/vec2';

export type { Vec2, RngState };
export type Cellref = { row: number; col: number };
export type AbilityId = 'powerShot' | 'shockwave' | 'pierce';
export type PieceType = 'bumper' | 'mirror' | 'booster' | 'portal' | 'splitter';
export type PieceCode = 'PB' | 'PM' | 'PD' | 'PA' | 'PS';
/** Level queue codes → piece types (GDD §7.3). */
export const PIECE_CODE: Readonly<Record<PieceCode, PieceType>> = Object.freeze({
  PB: 'bumper',
  PM: 'mirror',
  PD: 'booster',
  PA: 'portal',
  PS: 'splitter',
});
export type MirrorDir = '/' | '\\';

export interface LevelDef {
  id: number;
  seed: number;
  balls: number;
  startRow: number;
  rows: string[][];
  pieces: PieceCode[];
  par3: number;
  par2: number;
  abilityHint?: AbilityId;
}

export type Difficulty = 'easy' | 'medium' | 'hard';
/** Endless without a difficulty is Easy (RULE-END-05). */
export type Mode =
  { kind: 'endless'; difficulty?: Difficulty } | { kind: 'level'; level: LevelDef };
export interface RunConfig {
  mode: Mode;
  seed: number;
  ability: AbilityId;
}

export type Phase = 'AIMING' | 'RESOLVING' | 'WON' | 'LOST';
export type LoseReason = 'crushed' | 'coreLost';

export type Placement =
  | { type: 'bumper' | 'booster' | 'splitter'; at: Cellref }
  | { type: 'mirror'; at: Cellref; dir: MirrorDir }
  | { type: 'portal'; entry: Cellref; exit: Cellref };

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export type FireError = 'WRONG_PHASE' | 'INVALID_AIM';
export type PlaceError =
  'WRONG_PHASE' | 'NO_PIECE' | 'TYPE_MISMATCH' | 'OUT_OF_RANGE' | 'CELL_OCCUPIED' | 'SAME_CELL';
export type AbilityError = 'WRONG_PHASE' | 'NOT_CHARGED' | 'ALREADY_ARMED' | 'BUY_LIMIT';
export type ReviveError = 'WRONG_PHASE' | 'NOT_ENDLESS';

export type BlockType = 'square' | 'triangle' | 'bomb' | 'steel' | 'cluster' | 'moving';
export type Shape = 'square' | 'triNE' | 'triNW' | 'triSE' | 'triSW';
export type PickupType = 'ring' | 'coin' | 'laserH' | 'laserV' | 'laserX';

export interface BlockCell {
  kind: 'block';
  id: number;
  type: BlockType;
  hp: number;
  maxHp: number;
  shape: Shape;
  moveDir?: -1 | 1;
}
export interface PickupCell {
  kind: 'pickup';
  id: number;
  type: PickupType;
  firedThisTurn: boolean;
}
export type Cell =
  | { kind: 'empty' }
  | BlockCell
  | PickupCell
  | { kind: 'core'; id: number; golden: boolean }
  | { kind: 'piece'; id: number; type: 'bumper' | 'booster' | 'splitter' }
  | { kind: 'piece'; id: number; type: 'mirror'; dir: MirrorDir }
  | { kind: 'piece'; id: number; type: 'portalEntry' | 'portalExit'; pair: number };

export interface Ball {
  id: number;
  x: number;
  y: number;
  /** Units per tick, |v| = 12. */
  vx: number;
  vy: number;
  bonus: boolean;
  alive: boolean;
  damageBonus: 0 | 1 | 2;
  insideTriggers: number[];
  insidePierce: number[];
  /** Splitters this ball used this flight: the first `splitN` entries (RULE-PC-14). */
  splitUsed: number[];
  splitN: number;
  /** Portal pairs this ball used this flight: the first `portalN` entries (RULE-PC-13). */
  portalsUsed: number[];
  portalN: number;
}

export interface RunState {
  phase: Phase;
  loseReason: LoseReason | null;
  turn: number;
  ballCount: number;
  ballsGainedThisTurn: number;
  launchX: number;
  nextLaunchX: number | null;
  turnTick: number;
  ballsToLaunch: number;
  launchCooldown: number;
  aimDir: Vec2 | null;
  balls: Ball[];
  grid: Cell[];
  offRows: number;
  meter: { charge: number };
  meterFullEmitted: boolean;
  pendingAbility: AbilityId | null;
  activeShot: { damage: number; pierce: boolean };
  /** Splitters that already paid their +1 ball this turn (RULE-PC-14). */
  splitGains: number[];
  /** Abilities bought with coins this run (RULE-ABL-05). */
  abilityBuys: number;
  /** Continues this run (RULE-END-06). */
  revives: number;
  turbo: boolean;
  pieces: {
    queue: PieceType[];
    bag: PieceType[];
    bagPos: number;
    levelRemaining: PieceType[];
    tentative: Placement | null;
    nextPortalPair: number;
  };
  rngBoard: RngState;
  rngPieces: RngState;
  coinsThisRun: number;
  stats: { blocksDestroyed: number; damageDealt: number; piecesPlaced: number };
  nextEntityId: number;
}

export type BounceSurface = 'wall' | 'ceiling' | 'block' | 'bumper' | 'mirror';
export type DestroyCause = 'ball' | 'laser' | 'bomb' | 'shockwave' | 'goldenCore' | 'revive';

export type GameEvent =
  | { t: 'ballLaunched'; ballId: number }
  | {
      t: 'ballBounced';
      ballId: number;
      surface: BounceSurface;
      x: number;
      y: number;
      entityId?: number;
    }
  | { t: 'blockHit'; blockId: number; hpAfter: number; by: 'ball' | 'laser' }
  | {
      t: 'blockDestroyed';
      blockId: number;
      row: number;
      col: number;
      type: BlockType;
      cause: DestroyCause;
    }
  | { t: 'pickupCollected'; pickupId: number; type: PickupType; auto: boolean }
  | {
      t: 'laserFired';
      pickupId: number;
      type: 'laserH' | 'laserV' | 'laserX';
      row: number;
      col: number;
    }
  | { t: 'bombExploded'; blockId: number; row: number; col: number }
  | { t: 'bonusBallSpawned'; ballId: number; source: 'cluster' | 'splitter' }
  | { t: 'boosted'; ballId: number; damageBonus: 1 | 2 }
  | { t: 'portalTravel'; ballId: number; pair: number }
  | { t: 'splitGain'; pieceId: number }
  | { t: 'revived'; turn: number }
  | { t: 'pieceCommitted'; placement: Placement; ids: number[] }
  | { t: 'coreSunk'; ballId: number; golden: boolean }
  | { t: 'ballLanded'; ballId: number; x: number; setsLaunch: boolean }
  | { t: 'turnEnded'; turn: number; recalled: boolean }
  | { t: 'rowsAdvanced' }
  | { t: 'rowSpawned'; turn: number }
  | { t: 'meterFull' }
  | { t: 'abilityActivated'; id: AbilityId }
  | { t: 'won'; turnsUsed: number; stars: 1 | 2 | 3 }
  | { t: 'lost'; turn: number; reason: LoseReason };

export interface AimPreview {
  points: Vec2[];
  portalJumps: number[];
}

export interface RunSnapshot {
  v: 3;
  config: { mode: 'endless'; difficulty?: Difficulty } | { mode: 'level'; levelId: number };
  seed: number;
  ability: AbilityId;
  turn: number;
  ballCount: number;
  launchX: number;
  offRows: number;
  grid: string[];
  meter: number;
  pendingAbility: AbilityId | null;
  pieces: {
    queue: PieceType[];
    bag: PieceType[];
    bagPos: number;
    levelRemaining: PieceType[];
    nextPortalPair: number;
  };
  rngBoard: [number, number, number, number];
  rngPieces: [number, number, number, number];
  coinsThisRun: number;
  stats: { blocksDestroyed: number; damageDealt: number; piecesPlaced: number };
  abilityBuys: number;
  revives: number;
  nextEntityId: number;
  hash: string;
}

/** The Run API (Tech Spec §2). */
export interface Run {
  readonly config: RunConfig;
  readonly state: RunState;
  /** Active piece first, length ≤ 3. */
  pieceQueue(): readonly PieceType[];
  /** Tentative; replaces any previous placement (RULE-PC-03). */
  setPlacement(p: Placement): Result<void, PlaceError>;
  clearPlacement(): void;
  aimPreview(dir: Vec2, mode: 'short' | 'long'): AimPreview | null;
  /** Meter full, or `bought` with coins (the app charges them, RULE-ABL-05). */
  activateAbility(o?: { bought?: boolean }): Result<void, AbilityError>;
  /** Endless, after a loss: wipe the bottom rows and play on (RULE-END-06). */
  revive(): Result<void, ReviveError>;
  fire(dir: Vec2): Result<void, FireError>;
  tick(): void;
  recall(): Result<void, 'NOT_AVAILABLE'>;
  setTurbo(on: boolean): void;
  speedMultiplier(): 1 | 2 | 3 | 4;
  drainEvents(out: GameEvent[]): number;
  snapshot(): RunSnapshot;
}

/** RANGE: a field is out of range though the hash matches (an edited save, Tech Spec §6.1). */
export type SnapshotErrorCode =
  'HASH_MISMATCH' | 'VERSION' | 'UNKNOWN_LEVEL' | 'WRONG_PHASE' | 'RANGE';

export class SnapshotError extends Error {
  readonly code: SnapshotErrorCode;
  constructor(code: SnapshotErrorCode) {
    super(`SnapshotError: ${code}`);
    this.name = 'SnapshotError';
    this.code = code;
  }
}
