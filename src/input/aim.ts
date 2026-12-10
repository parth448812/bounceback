// Aim controller (Tech Spec §7.3): step aim over AIM_TABLE or a free pointer vector; last input wins.
import { AIM_TABLE, isValidAim, type AimPreview, type Run, type Vec2 } from '../core/index';
import { nearestAimIndex } from './devices/gamepad';
import type { Intent } from './intents';

export const AIM_INDEX_UP = 164;
const LAST = AIM_TABLE.length - 1;

export class AimController {
  aimIndex = AIM_INDEX_UP;
  private free: Vec2 | null = null;
  private last: 'step' | 'free' = 'step';

  handle(i: Intent): boolean {
    switch (i.t) {
      case 'AimSet':
        this.free = { x: i.dir.x, y: i.dir.y };
        this.last = 'free';
        return true;
      case 'AimStep':
        if (this.last === 'free' && this.free && isValidAim(this.free))
          this.aimIndex = nearestAimIndex(this.free.x, this.free.y);
        this.aimIndex = Math.min(LAST, Math.max(0, this.aimIndex + i.n));
        this.last = 'step';
        return true;
      case 'AimNudge':
        this.nudge(i.deg);
        return true;
      case 'AimCancel':
        this.free = null;
        this.last = 'free';
        return true;
      default:
        return false;
    }
  }

  /** Turn the current aim (or straight up) by `deg`, clamped to the valid 8°…172° range. */
  private nudge(deg: number): void {
    const d = this.current() ?? (AIM_TABLE[AIM_INDEX_UP] as Vec2);
    const len = Math.hypot(d.x, d.y);
    const a = Math.atan2(d.x / len, -d.y / len) + (deg * Math.PI) / 180;
    const first = AIM_TABLE[0] as Vec2;
    const lastDir = AIM_TABLE[LAST] as Vec2;
    const limit = Math.atan2(first.x, -first.y);
    let next: Vec2;
    if (a >= limit) next = { x: first.x, y: first.y };
    else if (a <= -limit) next = { x: lastDir.x, y: lastDir.y };
    else next = { x: Math.sin(a), y: -Math.cos(a) };
    this.free = next;
    this.last = 'free';
  }

  /** The aim that would fire now, or null when there is no valid aim (no guide, no fire). */
  current(): Vec2 | null {
    if (this.last === 'step') return AIM_TABLE[this.aimIndex] ?? null;
    return this.free && isValidAim(this.free) ? this.free : null;
  }

  /** The current aim as an angle: 0° = right, 90° = straight up, 180° = left; null with none. */
  degrees(): number | null {
    const d = this.current();
    return d ? (Math.atan2(-d.y, d.x) * 180) / Math.PI : null;
  }

  preview(run: Run, mode: 'short' | 'long'): AimPreview | null {
    const d = this.current();
    return d ? run.aimPreview(d, mode) : null;
  }

  /** Fire the current aim. Pointer aims are consumed by firing. */
  fire(run: Run, send: (d: Vec2) => boolean = (d) => run.fire(d).ok): boolean {
    const d = this.current();
    if (!d) return false;
    const ok = send(d);
    if (ok && this.last === 'free') this.free = null;
    return ok;
  }
}
