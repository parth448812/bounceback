// Gamepad (standard mapping) device → intents, polled once per frame (GDD §10.3).
import { AIM_TABLE } from '../../core/index';
import {
  HOLD_TO_RECALL_MS,
  type Intent,
  type IntentSink,
  type ModeSource,
  type Timers,
} from '../intents';

export const PAD = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  RT: 7,
  START: 9,
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
} as const;

export interface PadSnapshot {
  buttons: readonly boolean[];
  axes: readonly number[];
}

export const STICK_DEADZONE = 0.5;

/** Index of the AIM_TABLE entry closest in direction to (x, y). */
export function nearestAimIndex(x: number, y: number): number {
  let best = 0;
  let bestDot = -Infinity;
  for (let i = 0; i < AIM_TABLE.length; i++) {
    const d = AIM_TABLE[i];
    if (!d) continue;
    const dot = d.x * x + d.y * y;
    if (dot > bestDot) {
      bestDot = dot;
      best = i;
    }
  }
  return best;
}

export class GamepadDevice {
  private prev: readonly boolean[] = [];
  private lastStick = -1;
  private recallTimer: unknown = null;

  constructor(
    private readonly ctx: ModeSource,
    private readonly emit: IntentSink,
    private readonly timers: Timers,
  ) {}

  poll(pad: PadSnapshot | null): void {
    if (!pad) {
      this.prev = [];
      return;
    }
    const mode = this.ctx.mode();
    const pressed = (b: number) => pad.buttons[b] === true && this.prev[b] !== true;
    const released = (b: number) => pad.buttons[b] !== true && this.prev[b] === true;
    const out = (i: Intent) => {
      this.emit(i);
    };

    if (mode === 'menu') {
      if (pressed(PAD.UP)) out({ t: 'Nav', dir: 'up' });
      if (pressed(PAD.DOWN)) out({ t: 'Nav', dir: 'down' });
      if (pressed(PAD.LEFT)) out({ t: 'Nav', dir: 'left' });
      if (pressed(PAD.RIGHT)) out({ t: 'Nav', dir: 'right' });
      if (pressed(PAD.A)) out({ t: 'Select' });
      if (pressed(PAD.B)) out({ t: 'Back' });
    } else if (mode === 'resolving') {
      if (pressed(PAD.RT)) out({ t: 'Turbo' });
      if (pressed(PAD.START)) out({ t: 'Pause' });
      if (pressed(PAD.B)) {
        this.recallTimer = this.timers.setTimeout(() => {
          this.recallTimer = null;
          this.emit({ t: 'Recall' });
        }, HOLD_TO_RECALL_MS);
      }
    } else if (mode === 'place') {
      if (pressed(PAD.A)) out({ t: 'Place' });
      if (pressed(PAD.Y)) out({ t: 'Rotate' });
      if (pressed(PAD.X)) out({ t: 'PlaceMode', on: false });
      if (pressed(PAD.B)) out({ t: 'Back' });
      if (pressed(PAD.START)) out({ t: 'Pause' });
      if (pressed(PAD.UP)) out({ t: 'CursorMove', dx: 0, dy: -1 });
      if (pressed(PAD.DOWN)) out({ t: 'CursorMove', dx: 0, dy: 1 });
      if (pressed(PAD.LEFT)) out({ t: 'CursorMove', dx: -1, dy: 0 });
      if (pressed(PAD.RIGHT)) out({ t: 'CursorMove', dx: 1, dy: 0 });
    } else {
      if (pressed(PAD.A)) out({ t: 'Fire' });
      if (pressed(PAD.X)) out({ t: 'PlaceMode', on: true });
      if (pressed(PAD.Y)) out({ t: 'Ability' });
      if (pressed(PAD.LB)) out({ t: 'AimStep', n: 1 });
      if (pressed(PAD.RB)) out({ t: 'AimStep', n: -1 });
      if (pressed(PAD.B)) out({ t: 'Back' });
      if (pressed(PAD.START)) out({ t: 'Pause' });
      const x = pad.axes[0] ?? 0;
      const y = pad.axes[1] ?? 0;
      if (Math.hypot(x, y) > STICK_DEADZONE) {
        const k = nearestAimIndex(x, y);
        const dir = AIM_TABLE[k];
        if (k !== this.lastStick && dir) {
          this.lastStick = k;
          out({ t: 'AimSet', dir });
        }
      } else this.lastStick = -1;
    }
    if (released(PAD.B) && this.recallTimer !== null) {
      this.timers.clearTimeout(this.recallTimer);
      this.recallTimer = null;
    }
    this.prev = pad.buttons.slice();
  }

  /** Read the first connected standard gamepad, if any. */
  static read(nav: Navigator): PadSnapshot | null {
    const pads = typeof nav.getGamepads === 'function' ? nav.getGamepads() : [];
    for (const p of pads) {
      if (p?.connected) return { buttons: p.buttons.map((b) => b.pressed), axes: p.axes };
    }
    return null;
  }
}
