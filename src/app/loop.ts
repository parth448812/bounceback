// Fixed-step game loop (Tech Spec §7.1): 120 Hz ticks × speed multiplier, ≤ 16 ticks per frame.
export const TICK_MS = 1000 / 120;
export const MAX_FRAME_MS = 250;
export const MAX_STEPS = 16;

export interface LoopDeps {
  raf(cb: (now: number) => void): number;
  caf(id: number): void;
  step(): void;
  multiplier(): number;
  afterFrame(): void;
  /** A frame threw (Tech Spec §10): the loop goes on unless this stops it (LOOP-06). */
  onError?: (e: unknown) => void;
}

export class Loop {
  running = false;
  accumulator = 0;
  private last: number | null = null;
  private handle: number | null = null;
  private readonly frame = (now: number) => {
    this.onFrame(now);
  };

  constructor(private readonly d: LoopDeps) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = null;
    this.accumulator = 0;
    this.handle = this.d.raf(this.frame);
  }

  stop(): void {
    this.running = false;
    if (this.handle !== null) this.d.caf(this.handle);
    this.handle = null;
  }

  /** How far the next tick is, in [0, 1): renderers interpolate balls by it (Tech Spec §7.1). */
  alpha(): number {
    const a = this.accumulator / TICK_MS;
    return a < 1 ? a : 0.999999;
  }

  private isRunning(): boolean {
    return this.running;
  }

  onFrame(now: number): void {
    this.handle = null;
    if (!this.running) return; // NFR-06: nothing rescheduled while paused or in menus
    try {
      this.runFrame(now);
    } catch (e) {
      // One bad frame must not freeze the game for good (QA-T2-08).
      this.accumulator = 0;
      this.last = now;
      this.d.onError?.(e);
    }
    // afterFrame or onError may stop the loop (e.g. the run ended and the app left the Game screen).
    if (this.isRunning()) this.handle = this.d.raf(this.frame);
  }

  private runFrame(now: number): void {
    if (this.last !== null) {
      this.accumulator += Math.min(now - this.last, MAX_FRAME_MS) * this.d.multiplier();
      let steps = 0;
      while (this.accumulator >= TICK_MS && steps < MAX_STEPS) {
        this.d.step();
        this.accumulator -= TICK_MS;
        steps++;
      }
      if (steps === MAX_STEPS) this.accumulator = 0;
    }
    this.last = now;
    this.d.afterFrame();
  }
}
