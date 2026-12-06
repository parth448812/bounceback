// Headless run summary:  pnpm sim --seed 1 --turns 50 [--aim <index>|cycle] [--pieces auto|none]
// Each turn places the active piece (default: auto, a fixed scan of rows 3–7) and fires one aim
// (default: a fixed cycle through AIM_TABLE), then prints a summary.
import { AIM_TABLE, COLS, createRun, stateHash, type Run } from '../src/core/index.ts';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  return v ?? fallback;
}

const seed = Number(arg('seed', '1')) >>> 0;
const turns = Number(arg('turns', '50'));
const aimArg = arg('aim', 'cycle');
const piecesArg = arg('pieces', 'auto');
if (piecesArg !== 'auto' && piecesArg !== 'none') throw new Error('--pieces must be auto or none');

/** Put the active piece on the first empty cell of rows 3–7, starting at a turn-dependent column. */
function placeActive(run: Run, t: number): void {
  const active = run.pieceQueue()[0];
  if (active !== 'bumper' && active !== 'mirror') return;
  for (let row = 3; row <= 7; row++) {
    for (let k = 0; k < COLS; k++) {
      const col = (t * 3 + k) % COLS;
      const at = { row, col };
      const ok = run.setPlacement(
        active === 'mirror'
          ? { type: 'mirror', at, dir: t % 2 === 0 ? '/' : '\\' }
          : { type: 'bumper', at },
      ).ok;
      if (ok) return;
    }
  }
}
if (!Number.isInteger(turns) || turns < 1) throw new Error('--turns must be a positive integer');

const run = createRun({ mode: { kind: 'endless' }, seed, ability: 'powerShot' });
let ticks = 0;
for (let t = 0; t < turns && run.state.phase === 'AIMING'; t++) {
  const index = aimArg === 'cycle' ? (17 + t * 53) % AIM_TABLE.length : Number(aimArg);
  const dir = AIM_TABLE[index];
  if (dir === undefined) throw new Error(`--aim must be 0..${AIM_TABLE.length - 1} or "cycle"`);
  if (piecesArg === 'auto') placeActive(run, t);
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
      pieces: piecesArg,
      phase: s.phase,
      turn: s.turn,
      loseReason: s.loseReason,
      ballCount: s.ballCount,
      launchX: s.launchX,
      ticks,
      stats: s.stats,
      pieceQueue: run.pieceQueue(),
      hash: stateHash(run),
    },
    null,
    2,
  ),
);
