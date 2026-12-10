// QA Track 5 probe (not shipped): run the golden replays plus long seeded runs and return every
// per-turn hash, so the same code can be compared across JS engines (Node/V8 vs WebKit/JSC).
import {
  AIM_TABLE,
  createRun,
  restoreRun,
  stateHash,
  type AbilityId,
  type Placement,
  type Run,
} from '../../../src/core/index';
import { levelById } from '../../../src/content/levels/index';
import g1 from '../../golden/gld-01.json';
import g2 from '../../golden/gld-02.json';
import g3 from '../../golden/gld-03.json';
import g4 from '../../golden/gld-04.json';
import g5 from '../../golden/gld-05.json';

interface Move {
  aim: number;
  placement: Placement | null;
  ability?: boolean;
}

function resolve(run: Run): void {
  let n = 0;
  while (run.state.phase === 'RESOLVING') {
    if (n++ > 20_000) throw new Error('resolve cap');
    run.tick();
  }
}

function play(run: Run, moves: readonly Move[]): string[] {
  const out: string[] = [];
  for (const m of moves) {
    if (run.state.phase !== 'AIMING') break;
    if (m.ability) run.activateAbility();
    if (m.placement) run.setPlacement(m.placement);
    const dir = AIM_TABLE[m.aim];
    if (!dir) throw new Error('aim');
    run.fire(dir);
    resolve(run);
    out.push(stateHash(run));
  }
  return out;
}

/** xorshift for choosing aims in the soak (test-side only). */
function aimStream(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s % AIM_TABLE.length;
  };
}

export interface DeterminismResult {
  golden: Record<string, { got: string[]; want: string[] }>;
  soak: Record<string, string[]>;
  ms: number;
}

export function runAll(opts: { soakSeeds: number; soakTurns: number }): DeterminismResult {
  const t0 = Date.now();
  const golden: DeterminismResult['golden'] = {};
  {
    const run = createRun({ mode: { kind: 'endless' }, seed: g1.seed, ability: 'powerShot' });
    golden['GLD-01'] = {
      got: play(
        run,
        g1.aims.map((a) => ({ aim: a, placement: null })),
      ),
      want: g1.hashes,
    };
  }
  const movesFiles: [string, unknown][] = [
    ['GLD-02', g2],
    ['GLD-04', g4],
    ['GLD-05', g5],
  ];
  for (const [id, raw] of movesFiles) {
    const r = raw as
      | { runs: { seed: number; ability: AbilityId; moves: Move[]; hashes: string[] }[] }
      | { seed: number; ability: AbilityId; moves: Move[]; hashes: string[] };
    const runs = 'runs' in r ? r.runs : [r];
    runs.forEach((g, i) => {
      const run = createRun({ mode: { kind: 'endless' }, seed: g.seed, ability: g.ability });
      golden[`${id}#${i}`] = { got: play(run, g.moves), want: g.hashes };
    });
  }
  for (const r of g3.runs) {
    const level = levelById(r.level);
    if (!level) throw new Error('level');
    const run = createRun({
      mode: { kind: 'level', level },
      seed: level.seed,
      ability: 'powerShot',
    });
    golden[`GLD-03#L${r.level}`] = { got: play(run, r.moves as Move[]), want: r.hashes };
  }
  // Long seeded Endless runs with pseudo-random aims; every 25 turns round-trip the snapshot
  // through JSON (what the save does) and keep playing the restored run.
  const soak: DeterminismResult['soak'] = {};
  for (let seed = 1; seed <= opts.soakSeeds; seed++) {
    let run = createRun({ mode: { kind: 'endless' }, seed, ability: 'shockwave' });
    const next = aimStream(seed * 7919);
    const hashes: string[] = [];
    for (let t = 0; t < opts.soakTurns && run.state.phase === 'AIMING'; t++) {
      const dir = AIM_TABLE[next()];
      if (!dir) throw new Error('aim');
      run.fire(dir);
      resolve(run);
      hashes.push(stateHash(run));
      if (t % 25 === 24 && run.state.phase === 'AIMING') {
        run = restoreRun(JSON.parse(JSON.stringify(run.snapshot())));
        hashes.push(`R:${stateHash(run)}`);
      }
    }
    hashes.push(`END:${run.state.phase}:${run.state.turn}`);
    soak[`seed${seed}`] = hashes;
  }
  return { golden, soak, ms: Date.now() - t0 };
}
