// Core public API (Tech Spec §2). Grows milestone by milestone.
export * from './types';
export { AIM_TABLE } from './aimTable.generated';
export { isValidAim } from './physics/launch';
export { MIN_LAUNCH_SIN } from './balance';
export { stateHash } from './hash';
export { createRun, restoreRun, __testing } from './turn/run';
