import { GEOM_EPS, MIN_LAUNCH_SIN } from '../balance';
import type { Vec2 } from '../math/vec2';

/**
 * RULE-AIM-02: valid when the aim points upward at ≥ 8° above horizontal.
 * Uses the DET-06 epsilon so AIM_TABLE[0] (exactly sin 8° upward) always passes (Tech Spec §5.10).
 */
export function isValidAim(dir: Vec2): boolean {
  const len = Math.sqrt(dir.x * dir.x + dir.y * dir.y);
  if (!(len > 0) || !Number.isFinite(len)) return false;
  return -dir.y >= (MIN_LAUNCH_SIN - GEOM_EPS) * len;
}
