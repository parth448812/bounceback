// One game run on screen: the core Run plus its input controllers, turn snapshots and error recovery.
import {
  restoreRun,
  starsFor,
  type GameEvent,
  type LoseReason,
  type Run,
  type RunSnapshot,
} from '../core/index';
import { levelById } from '../content/levels/index';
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
  onLost(score: number, reason: LoseReason): void;
  /** A level was won by sinking the Core (RULE-CORE-02). */
  onWon?: (turnsUsed: number, stars: 1 | 2 | 3) => void;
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
    if (this.ended) return this.events;
    const st = this.run.state;
    if (st.phase === 'LOST') {
      this.ended = true;
      this.hooks.onLost(st.turn, st.loseReason ?? 'crushed');
    } else if (st.phase === 'WON') {
      this.ended = true;
      const mode = this.run.config.mode;
      this.hooks.onWon?.(st.turn, mode.kind === 'level' ? starsFor(mode.level, st.turn) : 1);
    }
    return this.events;
  }

  /** Continue an Endless run after a loss (RULE-END-06); false if the core refused. */
  revive(): boolean {
    if (!this.run.revive().ok) return false;
    this.ended = false;
    this.lastSnapshot = this.run.snapshot();
    this.placement.reset();
    this.aim.handle({ t: 'AimCancel' });
    this.aim.handle({ t: 'AimStep', n: 0 });
    this.hooks.onTurnStart(this.lastSnapshot);
    return true;
  }

  private restore(s: RunSnapshot): void {
    this.run = restoreRun(s, levelById);
    this.runVersion++;
    this.placement.reset();
  }
}
