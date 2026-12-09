// Game intent router + HUD actions (Tech Spec §7.3): routes intents to the aim and placement
// controllers and to recall / turbo / pause, by phase.
import type { Run } from '../core/index';
import type { AimController } from './aim';
import type { InputMode, Intent } from './intents';
import type { PlacementController } from './placement';

export interface HudActions {
  pause(): void;
}

export class GameInput {
  constructor(
    private readonly run: () => Run,
    readonly aim: AimController,
    readonly placement: PlacementController,
    private readonly hud: HudActions,
  ) {}

  mode(): InputMode {
    const phase = this.run().state.phase;
    if (phase === 'RESOLVING') return 'resolving';
    if (phase !== 'AIMING') return 'menu';
    return this.placement.active() ? 'place' : 'aim';
  }

  /** Returns true when the intent did something. */
  handle(i: Intent): boolean {
    const run = this.run();
    const phase = run.state.phase;
    if (i.t === 'Pause') {
      this.hud.pause();
      return true;
    }
    if (phase === 'RESOLVING') {
      // INP-05: only Turbo, Recall and Pause (Back acts as Pause) while balls fly.
      switch (i.t) {
        case 'Turbo':
          run.setTurbo(!run.state.turbo);
          return true;
        case 'Recall':
          return run.recall().ok;
        case 'Back':
          this.hud.pause();
          return true;
        default:
          return false;
      }
    }
    if (phase !== 'AIMING') return false;
    switch (i.t) {
      case 'Fire':
        this.placement.reset();
        return this.aim.fire(run);
      case 'Back':
        if (this.placement.handle(i)) return true;
        this.hud.pause();
        return true;
      case 'AimSet':
      case 'AimStep':
      case 'AimNudge':
      case 'AimCancel':
        return this.aim.handle(i);
      case 'Ability':
        return run.activateAbility().ok;
      default:
        return this.placement.handle(i);
    }
  }
}
