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
/** Fine-aim bar: degrees per screen point dragged (INT-08). */
export const NUDGE_DEG_PER_PT = 0.1;
