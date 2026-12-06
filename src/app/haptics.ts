// Haptic policy (Tech Spec §7.1): throttles block-destroyed taps and plays the danger warning
// once per turn. Native bridge calls every frame made the shell stutter on busy shots.
import type { Haptics } from '../platform/types';

export const HAPTIC_MIN_GAP_MS = 90;

export class HapticGate {
  private lastTap = Number.NEGATIVE_INFINITY;
  private warnedTurn = -1;

  constructor(
    private readonly h: Haptics,
    private readonly enabled: () => boolean,
  ) {}

  blockDestroyed(now: number): void {
    if (!this.enabled() || now - this.lastTap < HAPTIC_MIN_GAP_MS) return;
    this.lastTap = now;
    this.h.impact('light');
  }

  /** Call when a turn starts (AIMING); warns once if that turn starts in danger. */
  turnStart(turn: number, danger: boolean): void {
    if (!danger || turn === this.warnedTurn || !this.enabled()) return;
    this.warnedTurn = turn;
    this.h.warning();
  }
}
