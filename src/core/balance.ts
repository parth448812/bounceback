// Tuning constants from GDD §12. Literals only (DET-02): no trig at runtime.

export const COLS = 9;
export const ROWS = 12;
export const CELL = 100;
export const BLOCK_INSET = 4;
export const BOARD_W = COLS * CELL; // 900
export const BOARD_H = ROWS * CELL; // 1200

export const BALL_RADIUS = 12;
/** Units per second (RULE-LAUNCH-02). */
export const BALL_SPEED = 1440;
export const TICK_HZ = 120;
export const SUBSTEPS = 2;
/** Units per tick: 1440 / 120. */
export const BALL_SPEED_PER_TICK = 12;
export const LAUNCH_INTERVAL_TICKS = 6;
/** Launch y: the ball rests on the floor (RULE-LAUNCH-03). */
export const LAUNCH_Y = BOARD_H - BALL_RADIUS; // 1188

/** sin 8°: minimum upward component of a launch direction (RULE-AIM-02). */
export const MIN_LAUNCH_SIN = 0.13917310096006544;
/** sin 3°: anti-loop minimum for |vy| / speed (RULE-FLIGHT-02). */
export const MIN_VY_SIN = 0.052335956242943835;

export const PICKUP_RADIUS = 28;
export const CORE_RADIUS = 30;
export const BUMPER_RADIUS = 30;
export const MIRROR_INSET = 10;
export const BOOSTER_MAX_BONUS = 2;
export const PIECE_QUEUE_VISIBLE = 3;
/** Endless bag multiset, in this order before shuffling (RULE-PC-20). */
export const PIECE_BAG = Object.freeze([
  'bumper',
  'mirror',
  'mirror',
  'booster',
  'portal',
  'splitter',
] as const);
/** Turn on which each piece type joins the endless bag (GDD §12). */
export const PIECE_UNLOCK_TURN = Object.freeze({
  bumper: 1,
  mirror: 1,
  booster: 8,
  portal: 15,
  splitter: 25,
});

/** Cluster bonus-ball directions (RULE-BLK-05). */
export const CLUSTER_DIRS = Object.freeze([-0.6, -0.8, 0.6, -0.8]);
/** CLUSTER_DIRS × 12 as exact literals (units per tick). */
export const CLUSTER_VELOCITIES = Object.freeze([-7.2, -9.6, 7.2, -9.6]);

export const GOLDEN_CORE_EVERY = 10;
export const GOLDEN_CORE_COINS = 3;

export const AUTO_SPEED_2X_TICK = 360;
export const AUTO_SPEED_3X_TICK = 960;
export const TURBO_SPEED = 4;
export const RECALL_AVAILABLE_TICK = 240;
export const TURN_HARD_CAP_TICK = 10_800;
export const MAX_STEPS_PER_FRAME = 16;

export const ABILITY_CHARGE_PER_BALL = 20;
export const ENDLESS_START_LAUNCH_X = 450;
/** Endless rows spawn here; row 0 stays empty so balls can get over the top (RULE-END-02). */
export const ENDLESS_SPAWN_ROW = 1;
export const LEVEL_DEFAULT_START_ROW = 4;
export const AIM_GUIDE_STUB = 120;

/** Launch-point clamp (RULE-LAND-01). */
export const LAUNCH_X_MIN = BALL_RADIUS;
export const LAUNCH_X_MAX = BOARD_W - BALL_RADIUS;

/** Epsilon for geometric comparisons (DET-06). */
export const GEOM_EPS = 1e-9;
/** Extra push-out so a resolved contact is strictly separated (Tech Spec §4.2). */
export const PUSH_OUT_EPS = 1e-6;

/** Event ring buffer capacity (Tech Spec §2.3). */
export const EVENT_CAPACITY = 4096;
/** Ball pool growth chunk (Tech Spec §6.4). */
export const BALL_POOL_CHUNK = 64;
