import { describe, expect, it } from 'vitest';
import { Loop } from './loop';

function setup(mult = 1) {
  let frames: ((now: number) => void)[] = [];
  let ticks = 0;
  let after = 0;
  let m = mult;
  const loop = new Loop({
    raf: (cb) => {
      frames.push(cb);
      return frames.length;
    },
    caf: () => {
      frames = [];
    },
    step: () => {
      ticks++;
    },
    multiplier: () => m,
    afterFrame: () => {
      after++;
    },
  });
  return {
    loop,
    /** Run the scheduled frame callback at `now`; returns ticks it ran. */
    frame(now: number): number {
      const cb = frames.shift();
      if (!cb) throw new Error('no frame scheduled');
      const before = ticks;
      cb(now);
      return ticks - before;
    },
    scheduled: () => frames.length,
    afterCount: () => after,
    setMult: (x: number) => {
      m = x;
    },
  };
}

describe('game loop (Tech Spec §7.1)', () => {
  it('LOOP-01 16.667 ms frames at 1× → 2 ticks per frame', () => {
    const s = setup();
    s.loop.start();
    expect(s.frame(0)).toBe(0);
    let now = 0;
    for (let i = 0; i < 60; i++) {
      now += 16.667;
      expect(s.frame(now)).toBe(2);
    }
    expect(s.afterCount()).toBe(61);
  });

  it('LOOP-02 multiplier 3 → 6 ticks per frame', () => {
    const s = setup(3);
    s.loop.start();
    s.frame(1000);
    let now = 1000;
    for (let i = 0; i < 30; i++) {
      now += 16.667;
      expect(s.frame(now)).toBe(6);
    }
  });

  it('LOOP-03 a 5 s gap runs at most 16 ticks and resets the accumulator', () => {
    const s = setup();
    s.loop.start();
    s.frame(0);
    expect(s.frame(5000)).toBe(16);
    expect(s.loop.accumulator).toBe(0);
    expect(s.frame(5016.667)).toBe(2);
  });

  it('LOOP-04 stopped (paused / menus) → no rAF scheduled and late frames do nothing', () => {
    const s = setup();
    s.loop.start();
    s.frame(0);
    s.frame(16.667);
    expect(s.scheduled()).toBe(1);
    s.loop.stop();
    expect(s.scheduled()).toBe(0);
    expect(s.loop.running).toBe(false);
    // Restarting does not replay the time spent stopped.
    s.loop.start();
    s.loop.start(); // idempotent
    expect(s.scheduled()).toBe(1);
    expect(s.frame(60_000)).toBe(0);
    expect(s.frame(60_016.667)).toBe(2);
  });

  it('LOOP-04 a frame that arrives after stop does not reschedule', () => {
    let pending: ((now: number) => void) | undefined;
    let rafCalls = 0;
    const loop = new Loop({
      raf: (cb) => {
        pending = cb;
        rafCalls++;
        return 1;
      },
      caf: () => undefined, // a platform that can't cancel
      step: () => undefined,
      multiplier: () => 1,
      afterFrame: () => undefined,
    });
    loop.start();
    loop.stop();
    pending?.(16);
    expect(rafCalls).toBe(1);
  });

  it('LOOP-05 alpha() is the leftover accumulator over one tick', () => {
    const s = setup();
    s.loop.start();
    s.frame(0);
    expect(s.loop.alpha()).toBe(0);
    expect(s.frame(12.5)).toBe(1);
    expect(s.loop.alpha()).toBeCloseTo(0.5, 9);
    expect(s.frame(12.5 + 4.1666)).toBe(0);
    expect(s.loop.alpha()).toBeCloseTo(0.99999, 4);
    expect(s.loop.alpha()).toBeLessThan(1);
    expect(s.frame(5000)).toBe(16);
    expect(s.loop.alpha()).toBe(0);
  });

  it('LOOP-06 a frame that throws is reported to onError and the loop keeps running', () => {
    const cbs: ((t: number) => void)[] = [];
    const errors: unknown[] = [];
    let frames = 0;
    let steps = 0;
    const loop = new Loop({
      raf: (cb) => {
        cbs.push(cb);
        return cbs.length;
      },
      caf: () => undefined,
      step: () => {
        steps++;
        if (steps === 3) throw new Error('step hiccup');
      },
      multiplier: () => 1,
      afterFrame: () => {
        frames++;
        if (frames === 2) throw new Error('renderer hiccup');
      },
      onError: (e) => {
        errors.push(e);
      },
    });
    loop.start();
    for (let t = 0; t < 6; t++) (cbs.shift() ?? (() => undefined))(t * 16.667);
    expect(errors.map((e) => (e as Error).message).sort()).toEqual([
      'renderer hiccup',
      'step hiccup',
    ]);
    expect(cbs.length).toBe(1); // still scheduled
    expect(frames).toBeGreaterThan(3);
    // An onError that stops the loop (the app can't go on) leaves nothing scheduled.
    const loop2 = new Loop({
      raf: (cb) => {
        cbs.push(cb);
        return cbs.length;
      },
      caf: () => {
        cbs.length = 0;
      },
      step: () => undefined,
      multiplier: () => 1,
      afterFrame: () => {
        throw new Error('boom');
      },
      onError: () => {
        loop2.stop();
      },
    });
    cbs.length = 0;
    loop2.start();
    (cbs.shift() ?? fail)(0);
    expect(cbs.length).toBe(0);
    expect(loop2.running).toBe(false);
  });
});

function fail(): never {
  throw new Error('no frame scheduled');
}
