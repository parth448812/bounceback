// Performance boards (Test Plan §4.25). Dev and E2E builds only: release bundles never import this
// module (bootstrap loads it behind the test-hook guard, E2E-09).
// - perfBoardSnapshot: the PRF-04 board behind `?board=prf04` (QA-T5-03), an Endless run aiming
//   300 balls at a full 9×12 field, the same board every time so device runs compare.
// - perfTickRun: the PRF-01 fixture (tools/perf.ts in Node; E2E-24 times it in each browser engine).
import { AIM_TABLE, __testing, type GameEvent, type Run, type RunSnapshot } from '../core/index';
import { nextFloat, seedRng } from '../core/rng';

export const PERF_BALLS = 300;

/** Rows 0–8: 70 squares, 9 pieces (bumpers and mirrors) and 2 gaps. */
function perfRows(hp: number): string[][] {
  const S = `S${hp}`;
  const full = [S, S, S, S, S, S, S, S, S].join(' ');
  return [
    full,
    `${S} PB ${S} ${S} ${S} PM/ ${S} ${S} ${S}`,
    full,
    `PM\\ ${S} ${S} PB ${S} ${S} ${S} . ${S}`,
    full,
    `${S} ${S} PM/ ${S} ${S} ${S} PB ${S} ${S}`,
    full,
    `${S} PB ${S} ${S} PM\\ ${S} PM/ ${S} .`,
    full,
  ].map((r) => r.split(' '));
}

/** The PRF-04 board: turn 300 of an Endless run (default difficulty), 300 balls, nothing fired yet. */
export function perfBoardSnapshot(): RunSnapshot {
  const run = __testing.fromRows(
    { mode: { kind: 'endless' }, seed: 4, ability: 'powerShot' },
    { rows: perfRows(300), offRows: 0, ballCount: PERF_BALLS, launchX: 450, turn: 300 },
  );
  return run.snapshot();
}

/** `step()` = one frame's worth of work: tick, then drain events like the app loop does. */
export function perfTickRun(): { run: Run; reset: () => void; step: () => void } {
  const run = __testing.fromRows(
    { mode: { kind: 'endless' }, seed: 1, ability: 'powerShot' },
    { rows: perfRows(999999), offRows: 0, ballCount: 1, launchX: 350, turn: 1 },
  );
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

/** PRF-01's per-tick median, measured the way tools/perf.ts does. */
export function tickMedianMs(now: () => number): number {
  const { reset, step } = perfTickRun();
  for (let i = 0; i < 3000; i++) {
    if (i % 20 === 0) reset();
    step();
  }
  return (
    medianMs(
      300,
      () => {
        reset();
        for (let i = 0; i < 19; i++) step();
      },
      now,
    ) / 19
  );
}
