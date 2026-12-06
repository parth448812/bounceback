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
      case 'AimCancel':
        this.free = null;
        this.last = 'free';
        return true;
      default:
        return false;
    }
  }

  /** The aim that would fire now, or null when there is no valid aim (no guide, no fire). */
  current(): Vec2 | null {
    if (this.last === 'step') return AIM_TABLE[this.aimIndex] ?? null;
    return this.free && isValidAim(this.free) ? this.free : null;
  }

  preview(run: Run, mode: 'short' | 'long'): AimPreview | null {
    const d = this.current();
    return d ? run.aimPreview(d, mode) : null;
  }

  /** Fire the current aim. Pointer aims are consumed by firing. */
  fire(run: Run): boolean {
    const d = this.current();
    if (!d) return false;
    const ok = run.fire(d).ok;
    if (ok && this.last === 'free') this.free = null;
    return ok;
  }
}
