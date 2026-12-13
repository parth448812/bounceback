// Core public API (Tech Spec §2). Grows milestone by milestone.
export * from './types';
export { AIM_TABLE } from './aimTable.generated';
export { isValidAim } from './physics/launch';
export {
  ABILITY_CHARGE_PER_BALL,
  BALL_RADIUS,
  BOARD_H,
  BOARD_W,
  CELL,
  COLS,
  ENDLESS_DIFFICULTY,
  ENDLESS_START_LAUNCH_X as ENDLESS_LAUNCH_X,
  LAUNCH_Y,
  MAX_ABILITY_BUYS,
  MAX_REWINDS,
  MIN_LAUNCH_SIN,
  ROWS,
} from './balance';
export { dangerColumns } from './board/danger';
export { stateHash } from './hash';
export { createRun, restoreRun, __testing, type LevelLookup } from './turn/run';
export { LevelError, levelLayout, parseLevel, parseQueueCode, starsFor } from './board/level';
