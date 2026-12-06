// Shared perf fixtures (Test Plan §4.25). On the 9×12 board rows 0–8 hold the full PRF-01 field:
// 70 high-HP squares, 9 pieces (bumpers and mirrors) and 2 gaps, with 300 balls below in rows 10–11.
import { AIM_TABLE, type GameEvent, type Run } from '../../src/core/index';
import { seedRng, nextFloat } from '../../src/core/rng';
import { __testing, scenario } from '../support/index';

export const PERF_BALLS = 300;

/** `step()` = one frame's worth of work: tick, then drain events like the app loop does. */
export function perfRun(): { run: Run; reset: () => void; step: () => void } {
  const S = 'S999999';
  const full = [S, S, S, S, S, S, S, S, S].join(' ');
  const run = scenario({
    rows: [
      full,
      `${S} PB ${S} ${S} ${S} PM/ ${S} ${S} ${S}`,
      full,
      `PM\\ ${S} ${S} PB ${S} ${S} ${S} . ${S}`,
      full,
      `${S} ${S} PM/ ${S} ${S} ${S} PB ${S} ${S}`,
      full,
      `${S} PB ${S} ${S} PM\\ ${S} PM/ ${S} .`,
      full,
    ],
  });
  const rng = seedRng(2024);
  const init: { x: number; y: number; vx: number; vy: number }[] = [];
  for (let i = 0; i < PERF_BALLS; i++) {
    const dir = AIM_TABLE[Math.floor(nextFloat(rng) * AIM_TABLE.length)] ?? { x: 0, y: -1 };
    init.push({
      x: 20 + nextFloat(rng) * 860,
      y: 1010 + nextFloat(rng) * 160,
      vx: dir.x * 12,
      vy: dir.y * 12,
    });
  }
  for (const b of init) __testing.placeBall(run, b);
  const sink: GameEvent[] = [];
  const reset = (): void => {
    run.drainEvents(sink); // the app loop drains every frame
    __testing.resetBalls(run, init);
  };
  const step = (): void => {
    run.tick();
    run.drainEvents(sink);
  };
  return { run, reset, step };
}

/** Median of `samples` runs of `fn`, in ms. */
export function medianMs(samples: number, fn: () => void, now: () => number): number {
  const t: number[] = [];
  for (let i = 0; i < samples; i++) {
    const a = now();
    fn();
    t.push(now() - a);
  }
  t.sort((x, y) => x - y);
  return t[Math.floor(t.length / 2)] ?? Number.NaN;
}
