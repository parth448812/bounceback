// Device-agnostic input intents (ADR 0008, Tech Spec §7.3).
import type { Cellref, Vec2 } from '../core/index';

export type NavDir = 'up' | 'down' | 'left' | 'right';

export type Intent =
  | { t: 'AimSet'; dir: Vec2 }
  | { t: 'AimStep'; n: number }
  /** Fine aim: turn the current aim by `deg` degrees, positive = to the right (GDD §4.1). */
  | { t: 'AimNudge'; deg: number }
  | { t: 'AimCancel' }
  | { t: 'Fire' }
  | { t: 'PlaceMode'; on: boolean }
  | { t: 'CursorMove'; dx: number; dy: number }
  | { t: 'CursorTo'; cell: Cellref | null }
  | { t: 'Place' }
  | { t: 'Rotate' }
  | { t: 'TakeBack' }
  | { t: 'Turbo' }
  | { t: 'Recall' }
  | { t: 'Ability' }
  | { t: 'Pause' }
  | { t: 'Back' }
  | { t: 'Nav'; dir: NavDir }
  | { t: 'Select' };

export type IntentSink = (i: Intent) => void;

/** What the devices are driving right now. */
export type InputMode = 'aim' | 'place' | 'resolving' | 'menu';
export interface ModeSource {
  mode(): InputMode;
}

/** The subset of the platform Clock devices need for hold timers (structural). */
export interface Timers {
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(h: unknown): void;
}

export const KEY_REPEAT_FIRST_MS = 400;
export const KEY_REPEAT_EVERY_MS = 60;
export const AIM_STEP_FAST = 6;
export const HOLD_TO_RECALL_MS = 500;
/** Fine-aim bar (RULE-AIM-07, INT-08): gain for a slow drag, degrees per screen point. */
export const NUDGE_SLOW_DEG_PER_PT = 0.15;
/** Fine-aim bar: gain for a quick swipe, degrees per screen point. */
export const NUDGE_FAST_DEG_PER_PT = 1.2;
/** Drag speed (points per ms) at or under which the slow gain applies. */
export const NUDGE_SLOW_SPEED = 0.1;
/** Drag speed (points per ms) at or over which the fast gain applies. */
export const NUDGE_FAST_SPEED = 1;
/** Travel (points) before a press on the bar turns the aim; less is a tap (INT-09). */
export const NUDGE_TAP_SLOP = 4;
/** A tap on the bar's left or right half turns the aim this many degrees that way. */
export const NUDGE_TAP_DEG = 0.1;

/** Fine-aim gain (degrees per point) for a drag moving at `speed` points per ms. */
export function nudgeGain(speed: number): number {
  const t = Math.min(
    1,
    Math.max(0, (speed - NUDGE_SLOW_SPEED) / (NUDGE_FAST_SPEED - NUDGE_SLOW_SPEED)),
  );
  return NUDGE_SLOW_DEG_PER_PT + t * (NUDGE_FAST_DEG_PER_PT - NUDGE_SLOW_DEG_PER_PT);
}
