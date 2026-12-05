// Headless run summary:  pnpm sim --seed 1 --turns 50 [--aim <index>|cycle]
// Fires one aim per turn (default: a fixed cycle through AIM_TABLE) and prints a summary.
import { AIM_TABLE, createRun, stateHash } from '../src/core/index.ts';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  return v ?? fallback;
}

const seed = Number(arg('seed', '1')) >>> 0;
const turns = Number(arg('turns', '50'));
const aimArg = arg('aim', 'cycle');
if (!Number.isInteger(turns) || turns < 1) throw new Error('--turns must be a positive integer');

const run = createRun({ mode: { kind: 'endless' }, seed, ability: 'powerShot' });
let ticks = 0;
for (let t = 0; t < turns && run.state.phase === 'AIMING'; t++) {
  const index = aimArg === 'cycle' ? (17 + t * 53) % AIM_TABLE.length : Number(aimArg);
  const dir = AIM_TABLE[index];
  if (dir === undefined) throw new Error(`--aim must be 0..${AIM_TABLE.length - 1} or "cycle"`);
  run.fire(dir);
  const resolving = (): boolean => run.state.phase === 'RESOLVING';
  while (resolving()) {
    run.tick();
    ticks++;
  }
}

const s = run.state;
console.log(
  JSON.stringify(
    {
      seed,
      phase: s.phase,
      turn: s.turn,
      loseReason: s.loseReason,
      ballCount: s.ballCount,
      launchX: s.launchX,
      ticks,
      stats: s.stats,
      hash: stateHash(run),
    },
    null,
    2,
  ),
);
