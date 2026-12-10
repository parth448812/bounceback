// Deterministic time and input fakes (Test Plan §3: FakeClock, FakeGamepad).
export { FakeStorage } from '../../src/platform/fake';

interface Timer {
  id: number;
  at: number;
  cb: () => void;
}

/** A manual clock with setTimeout/clearTimeout. `advance(ms)` runs due timers in time order. */
export class FakeClock {
  private t: number;
  private timers: Timer[] = [];
  private nextId = 1;
  /** The wall clock reads `wallStart` at `start` and moves with `now()`. */
  constructor(
    private readonly start = 0,
    private readonly wallStart = start,
  ) {
    this.t = start;
  }
  now(): number {
    return this.t;
  }
  wallNow(): number {
    return this.wallStart + (this.t - this.start);
  }
  setTimeout(cb: () => void, ms: number): number {
    const id = this.nextId++;
    this.timers.push({ id, at: this.t + Math.max(0, ms), cb });
    return id;
  }
  clearTimeout(id: unknown): void {
    this.timers = this.timers.filter((x) => x.id !== id);
  }
  pending(): number {
    return this.timers.length;
  }
  advance(ms: number): void {
    const end = this.t + ms;
    for (;;) {
      let next: Timer | undefined;
      for (const x of this.timers) if (x.at <= end && (!next || x.at < next.at)) next = x;
      if (!next) break;
      const due = next;
      this.timers = this.timers.filter((x) => x !== due);
      this.t = due.at;
      due.cb();
    }
    this.t = end;
  }
}

/** Standard-mapping gamepad snapshot builder. */
export class FakeGamepad {
  buttons: boolean[] = Array.from({ length: 17 }, () => false);
  axes: number[] = [0, 0, 0, 0];
  press(i: number): this {
    this.buttons[i] = true;
    return this;
  }
  release(i: number): this {
    this.buttons[i] = false;
    return this;
  }
  stick(x: number, y: number): this {
    this.axes[0] = x;
    this.axes[1] = y;
    return this;
  }
  snapshot(): { buttons: readonly boolean[]; axes: readonly number[] } {
    return { buttons: this.buttons.slice(), axes: this.axes.slice() };
  }
}
