import { AUTO_SPEED_2X_TICK, AUTO_SPEED_3X_TICK } from '../balance';

/** RULE-SPEED-01/02: auto speed by turn tick; Turbo forces 4. */
export function speedFor(turnTick: number, turbo: boolean): 1 | 2 | 3 | 4 {
  if (turbo) return 4;
  if (turnTick < AUTO_SPEED_2X_TICK) return 1;
  if (turnTick < AUTO_SPEED_3X_TICK) return 2;
  return 3;
}
