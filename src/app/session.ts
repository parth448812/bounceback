// One game run on screen: the core Run plus its input controllers, turn snapshots and error recovery.
import { restoreRun, type GameEvent, type Run, type RunSnapshot } from '../core/index';
import { AimController } from '../input/aim';
import { GameInput } from '../input/hud';
import { PlacementController } from '../input/placement';
import { InvariantError, checkInvariants } from './errors';

export interface SessionHooks {
  dev: boolean;
  aimGuide(): 'short' | 'long';
  /** A new turn starts (AIMING): persist this snapshot as the active run. */
  onTurnStart(s: RunSnapshot): void;
  /** The run ended; `score` is the turn it was lost on (RULE-END-03). */
  onLost(score: number): void;
  onToast(msg: string): void;
  onPause?: () => void;
  log: (msg: string) => void;
}

export class GameSession {
  run: Run;
  readonly aim = new AimController();
  readonly placement: PlacementController;
  readonly input: GameInput;
  lastSnapshot: RunSnapshot;
  /** Increments whenever `run` is replaced (renderer rebuilds its scene). */
  runVersion = 0;
  /** Events drained this frame; valid until the next endFrame (core recycles them). */
  readonly events: GameEvent[] = [];
  private ended = false;

  constructor(
    run: Run,
    private readonly hooks: SessionHooks,
  ) {
    this.run = run;
    this.lastSnapshot = run.snapshot();
    this.placement = new PlacementController(() => this.run);
    this.input = new GameInput(() => this.run, this.aim, this.placement, {
      pause: () => this.hooks.onPause?.(),
    });
  }

  step(): void {
    this.run.tick();
  }

  /** Drain events, check invariants, and react to turn boundaries. */
  endFrame(): readonly GameEvent[] {
    this.run.drainEvents(this.events);
    const bad = checkInvariants(this.run.state);
    if (bad) {
      if (this.hooks.dev) throw new InvariantError(bad);
      this.hooks.log(`invariant: ${bad}; restoring turn ${this.lastSnapshot.turn}`);
      this.restore(this.lastSnapshot);
      this.events.length = 0;
      this.hooks.onToast('Turn reset');
      return this.events;
    }
    for (const e of this.events) {
      if (e.t === 'turnEnded' && this.run.state.phase === 'AIMING') {
        this.lastSnapshot = this.run.snapshot();
        this.aim.handle({ t: 'AimCancel' });
        this.aim.handle({ t: 'AimStep', n: 0 });
        this.hooks.onTurnStart(this.lastSnapshot);
      }
    }
    if (this.run.state.phase === 'LOST' && !this.ended) {
      this.ended = true;
      this.hooks.onLost(this.run.state.turn);
    }
    return this.events;
  }

  private restore(s: RunSnapshot): void {
    this.run = restoreRun(s);
    this.runVersion++;
    this.placement.reset();
  }
}
