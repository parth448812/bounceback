// Haptic policy (Tech Spec §7.1): throttles block-destroyed taps and plays the danger warning
// once per turn. Native bridge calls every frame made the shell stutter on busy shots.
import type { Haptics } from '../platform/types';

export const HAPTIC_MIN_GAP_MS = 90;

export class HapticGate {
  private lastLight = Number.NEGATIVE_INFINITY;
  private lastMedium = Number.NEGATIVE_INFINITY;
  private warnedTurn = -1;

  constructor(
    private readonly h: Haptics,
    private readonly enabled: () => boolean,
  ) {}

  blockDestroyed(now: number): void {
    this.play('light', now);
  }

  /** Light and medium impacts are each throttled to one per HAPTIC_MIN_GAP_MS. */
  play(style: 'light' | 'medium', now: number): void {
    if (!this.enabled()) return;
    const last = style === 'light' ? this.lastLight : this.lastMedium;
    if (now - last < HAPTIC_MIN_GAP_MS) return;
    if (style === 'light') this.lastLight = now;
    else this.lastMedium = now;
    this.h.impact(style);
  }

  /** Call when a turn starts (AIMING); warns once if that turn starts in danger. */
  turnStart(turn: number, danger: boolean): void {
    if (!danger || turn === this.warnedTurn || !this.enabled()) return;
    this.warnedTurn = turn;
    this.h.warning();
  }
}
