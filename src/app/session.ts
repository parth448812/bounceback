// One game run on screen: the core Run plus its input controllers, turn snapshots and error recovery.
import {
  restoreRun,
  starsFor,
  type GameEvent,
  type LoseReason,
  type Run,
  type RunSnapshot,
  type Vec2,
} from '../core/index';
import { levelById } from '../content/levels/index';
import type { FiredMove, RewindPoint } from '../meta/save';
import { AimController } from '../input/aim';
import { GameInput } from '../input/hud';
import { PlacementController } from '../input/placement';
import { InvariantError, checkInvariants } from './errors';

/** Ticks a replayed turn may take; the core recalls every ball at TURN_HARD_CAP_TICK anyway. */
const REPLAY_TICK_CAP = 100_000;

export interface SessionHooks {
  dev: boolean;
  aimGuide(): 'short' | 'long';
  /** A new turn starts (AIMING): persist this snapshot as the active run. */
  onTurnStart(s: RunSnapshot): void;
  /** The run ended; `score` is the turn it was lost on (RULE-END-03). */
  onLost(score: number, reason: LoseReason): void;
  /** A level was won by sinking the Core (RULE-CORE-02). */
  onWon?: (turnsUsed: number, stars: 1 | 2 | 3) => void;
  /** The player fired (RULE-TURN-07): `snap` is the state just before, `move` what was fired. */
  onFire?: (snap: RunSnapshot, move: FiredMove) => void;
  /** The player recalled the shot at this `turnTick`. */
  onRecall?: (tick: number) => void;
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
  /** After a paid rewind, the direction of the shot that was taken back (ghost path, RULE-TURN-08). */
  lastShot: Vec2 | null = null;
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
      fire: (d) => this.fire(d),
      recall: () => this.recall(),
    });
  }

  step(): void {
    this.run.tick();
  }

  /**
   * Fire `dir` and commit the move (RULE-TURN-07): the state just before Fire becomes the turn's
   * snapshot, so a Turn reset or a Resume starts from it (an armed or bought ability included).
   */
  fire(dir: Vec2): boolean {
    const run = this.run;
    if (run.state.phase !== 'AIMING') return false;
    const snap = run.snapshot();
    const t = run.state.pieces.tentative;
    const placement = t ? (JSON.parse(JSON.stringify(t)) as FiredMove['placement']) : null;
    if (!run.fire(dir).ok) return false;
    this.lastSnapshot = snap;
    this.lastShot = null;
    this.hooks.onFire?.(snap, { placement, dir: { x: dir.x, y: dir.y }, recallTick: null });
    return true;
  }

  recall(): boolean {
    const tick = this.run.state.turnTick;
    if (!this.run.recall().ok) return false;
    this.hooks.onRecall?.(tick);
    return true;
  }

  /**
   * Resume a run left mid-shot (RULE-TURN-07): replay `move` from the restored pre-Fire snapshot to
   * the end of the turn at once. False (nothing fired) when the move doesn't apply to this board.
   */
  replay(move: FiredMove): boolean {
    const run = this.run;
    if (move.placement && !run.setPlacement(move.placement).ok) return false;
    if (!run.fire(move.dir).ok) {
      run.clearPlacement();
      return false;
    }
    const sink = this.events;
    for (let n = 0; run.state.phase === 'RESOLVING' && n < REPLAY_TICK_CAP; n++) {
      if (run.state.turnTick === move.recallTick) run.recall();
      run.tick();
      run.drainEvents(sink);
      sink.length = 0;
    }
    if (run.state.phase === 'AIMING') this.turnStarted();
    else this.checkEnd();
    return true;
  }

  /** AIMING only: take the turn's snapshot again (after a bought ability, FSM-09). */
  checkpoint(): RunSnapshot {
    this.lastSnapshot = this.run.snapshot();
    return this.lastSnapshot;
  }

  /** The game loop caught an error (Tech Spec §10): back to the start of this turn. */
  recover(): void {
    this.restore(this.lastSnapshot);
    this.events.length = 0;
    this.hooks.onTurnStart(this.lastSnapshot);
    this.hooks.onToast('Turn reset');
  }

  /** Drain events, check invariants, and react to turn boundaries. */
  endFrame(): readonly GameEvent[] {
    this.run.drainEvents(this.events);
    const bad = checkInvariants(this.run.state);
    if (bad) {
      if (this.hooks.dev) throw new InvariantError(bad);
      this.hooks.log(`invariant: ${bad}; restoring turn ${this.lastSnapshot.turn}`);
      this.recover();
      return this.events;
    }
    for (const e of this.events) {
      if (e.t === 'turnEnded' && this.run.state.phase === 'AIMING') this.turnStarted();
    }
    this.checkEnd();
    return this.events;
  }

  private turnStarted(): void {
    this.lastSnapshot = this.run.snapshot();
    this.aim.handle({ t: 'AimCancel' });
    this.aim.handle({ t: 'AimStep', n: 0 });
    this.hooks.onTurnStart(this.lastSnapshot);
  }

  private checkEnd(): void {
    if (this.ended) return;
    const st = this.run.state;
    if (st.phase === 'LOST') {
      this.ended = true;
      this.hooks.onLost(st.turn, st.loseReason ?? 'crushed');
    } else if (st.phase === 'WON') {
      this.ended = true;
      const mode = this.run.config.mode;
      this.hooks.onWon?.(st.turn, mode.kind === 'level' ? starsFor(mode.level, st.turn) : 1);
    }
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

  /**
   * Rewind (RULE-TURN-08): back to the state just before `p`'s shot, with its piece placed again
   * and its aim set, as a new turn start. False (nothing changed) if the snapshot can't be restored.
   */
  rewindTo(p: RewindPoint): boolean {
    let run: Run;
    try {
      run = restoreRun(p.snap, levelById);
    } catch (e) {
      this.hooks.log(`rewind: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
    this.run = run;
    this.runVersion++;
    this.placement.reset();
    this.events.length = 0;
    this.ended = false;
    this.lastSnapshot = p.snap;
    if (p.move.placement && !run.setPlacement(p.move.placement).ok) run.clearPlacement();
    const dir = { x: p.move.dir.x, y: p.move.dir.y };
    this.aim.handle({ t: 'AimSet', dir });
    this.lastShot = dir;
    this.hooks.onTurnStart(p.snap);
    return true;
  }

  private restore(s: RunSnapshot): void {
    this.run = restoreRun(s, levelById);
    this.runVersion++;
    this.placement.reset();
  }
}
