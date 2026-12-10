// QA T5: Endless snapshots with many balls (random aims + revive), for the late-game frame probe.
import { writeFileSync } from 'node:fs';
import { AIM_TABLE, createRun } from '../../../src/core/index.ts';
const want = (process.env.AT ?? '150,300').split(',').map(Number);
let s = 2654435761 >>> 0;
const rnd = (n: number): number => {
  s ^= s << 13;
  s >>>= 0;
  s ^= s >>> 17;
  s ^= s << 5;
  s >>>= 0;
  return s % n;
};
const run = createRun({ mode: { kind: 'endless' }, seed: 1, ability: 'shockwave' });
for (let t = 1; t <= Math.max(...want) + 20; t++) {
  if (run.state.phase === 'LOST') run.revive();
  if (
    want.some((w) => run.state.turn >= w && !writeFileSync.name.startsWith('x')) &&
    run.state.phase === 'AIMING'
  ) {
    const w = want.shift()!;
    writeFileSync(new URL(`out/snap-${w}.json`, import.meta.url), JSON.stringify(run.snapshot()));
    console.log('wrote', w, 'turn', run.state.turn, 'balls', run.state.ballCount);
    if (want.length === 0) break;
  }
  run.fire(AIM_TABLE[rnd(AIM_TABLE.length)]!);
  while (run.state.phase === 'RESOLVING') run.tick();
}
