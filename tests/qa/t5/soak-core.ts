// QA T5: 1,000-turn Endless soak in plain Node. Random aims, revive on every loss, places the
// active piece when legal, uses the ability when full. Logs per-turn ticks/ms/balls/heap.
import { performance } from 'node:perf_hooks';
import {
  AIM_TABLE,
  COLS,
  ROWS,
  createRun,
  restoreRun,
  stateHash,
  type Run,
} from '../../../src/core/index.ts';
const TURNS = Number(process.env.TURNS ?? 1000);
const seed = Number(process.env.SEED ?? 1);
const gc = (globalThis as { gc?: () => void }).gc;
let s = (seed * 2654435761) >>> 0 || 1;
const rnd = (n: number): number => {
  s ^= s << 13;
  s >>>= 0;
  s ^= s >>> 17;
  s ^= s << 5;
  s >>>= 0;
  return s % n;
};
let run: Run = createRun({ mode: { kind: 'endless' }, seed, ability: 'shockwave' });
const rows: string[] = [];
let revives = 0,
  maxTicks = 0,
  maxMs = 0,
  maxBalls = 0,
  capHits = 0,
  placed = 0;
gc?.();
const heap0 = process.memoryUsage().heapUsed;
const t0 = performance.now();
for (let t = 1; t <= TURNS; t++) {
  if (run.state.phase === 'LOST') {
    const r = run.revive();
    if (!r.ok) {
      console.log(`turn ${t}: revive failed ${r.error}`);
      break;
    }
    revives++;
  }
  if (run.state.phase !== 'AIMING') {
    console.log(`turn ${t}: phase ${run.state.phase}`);
    break;
  }
  if (run.state.meter.charge > 0) {
    const a = run.activateAbility();
    void a;
  }
  const q = run.pieceQueue()[0];
  if (q) {
    for (let k = 0; k < 6; k++) {
      const at = { row: 1 + rnd(ROWS - 3), col: rnd(COLS) };
      const p =
        q === 'mirror'
          ? { type: q, at, dir: rnd(2) ? '/' : '\\' }
          : q === 'portal'
            ? { type: q, entry: at, exit: { row: 1 + rnd(ROWS - 3), col: rnd(COLS) } }
            : { type: q, at };
      const r = run.setPlacement(p as never);
      if (r.ok) {
        placed++;
        break;
      }
    }
  }
  const dir = AIM_TABLE[rnd(AIM_TABLE.length)]!;
  const ta = performance.now();
  const f = run.fire(dir);
  if (!f.ok) {
    console.log(`turn ${t}: fire ${f.error}`);
    break;
  }
  let n = 0;
  while ((run.state.phase as string) === 'RESOLVING') {
    run.tick();
    n++;
    if (n > 50_000) {
      console.log('stuck');
      break;
    }
  }
  const ms = performance.now() - ta;
  if (n >= 10_800) capHits++;
  maxTicks = Math.max(maxTicks, n);
  maxMs = Math.max(maxMs, ms);
  maxBalls = Math.max(maxBalls, run.state.ballCount);
  if (t % 10 === 0)
    console.log(
      `t${t} balls=${run.state.ballCount} ticks=${n} ms=${ms.toFixed(0)} revives=${revives}`,
    );
  if (t % 100 === 0 && run.state.phase === 'AIMING') {
    const snapJson = JSON.stringify(run.snapshot());
    const back = restoreRun(JSON.parse(snapJson));
    const same = stateHash(back) === stateHash(run);
    gc?.();
    rows.push(
      `t${t} balls=${run.state.ballCount} ticks=${n} ms=${ms.toFixed(1)} snap=${(snapJson.length / 1024).toFixed(1)}KB rt=${same} heapΔ=${((process.memoryUsage().heapUsed - heap0) / 1024).toFixed(0)}KB revives=${revives} score=${(run.state as { score?: number }).score ?? '-'}`,
    );
  }
}
console.log(rows.join('\n'));
console.log(
  JSON.stringify({
    seed,
    turns: run.state.turn,
    revives,
    maxTicks,
    maxMs: +maxMs.toFixed(1),
    maxBalls,
    capHits,
    placed,
    totalS: +((performance.now() - t0) / 1000).toFixed(1),
    hash: stateHash(run),
  }),
);
