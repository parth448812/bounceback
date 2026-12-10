// QA Track 2: model-based fuzzer for the App controller on the fake platform.
// Random sequences of everything a player (or the OS) can do: screens, intents, pause,
// background, kill and relaunch (with and without a flush), Continue, buys, finale timers,
// import/export, reset. After every step it checks invariants; any violation or throw fails with
// the seed and the action trace so it can be replayed. QA_T2_SEEDS / QA_T2_STEPS scale it up.
import { describe, expect, it } from 'vitest';
import { FakeClock } from '../support/fakes';
import { AppController } from '../../src/app/app';
import { SCREENS } from '../../src/app/fsm';
import type { Run } from '../../src/core/index';
import { LEVEL_COUNT } from '../../src/content/levels/index';
import { SAVE_KEY, SaveStore, defaultSave, loadSave, parseSave } from '../../src/meta/save';
import { encodeSave } from '../../src/meta/exportCode';
import { createFakePlatform, type FakePlatform } from '../../src/platform/fake';

function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface World {
  clock: FakeClock;
  platform: FakePlatform;
  store: SaveStore;
  app: AppController;
  /** How many times each Endless run (seed|difficulty) was counted in `runs`. */
  counted: Map<string, number>;
  lastRun: Run | null;
  baseRuns: { easy: number; medium: number; hard: number };
  trace: string[];
  logs: string[];
}

function makeApp(w: Pick<World, 'clock' | 'platform' | 'logs'>, store: SaveStore): AppController {
  const app = new AppController({
    platform: w.platform,
    store,
    dev: true,
    log: (m) => w.logs.push(m),
  });
  app.boot();
  return app;
}

async function relaunch(w: World, flushFirst: boolean): Promise<void> {
  if (flushFirst) {
    w.platform.lifecycle.background();
    await w.store.flush();
  }
  await w.store.idle();
  // Process death: timers and in-memory state are gone. New lifecycle listeners too.
  const clock = new FakeClock(w.clock.now());
  const platform = {
    ...w.platform,
    clock,
    lifecycle: new (w.platform.lifecycle.constructor as new () => FakePlatform['lifecycle'])(),
  };
  const loaded = await loadSave(platform.storage, clock);
  if (loaded.corrupt) throw new Error(`relaunch: stored save unreadable (${loaded.recoveredFrom})`);
  w.clock = clock;
  w.platform = platform;
  w.store = new SaveStore(platform.storage, clock, loaded.save);
  w.app = makeApp(w, w.store);
}

function runsOf(w: World) {
  const e = w.store.get().endless;
  return { easy: e.runs, medium: e.runsMedium, hard: e.runsHard };
}

function checkInvariants(w: World): void {
  const { app, store } = w;
  const v = app.view();
  const s = store.get();
  if (!SCREENS.includes(v.screen)) throw new Error(`bad screen ${v.screen}`);
  if ((v.screen === 'GAME' || v.screen === 'PAUSED') && !app.session)
    throw new Error(`${v.screen} without a session`);
  if (!Number.isInteger(s.coins) || s.coins < 0) throw new Error(`coins ${s.coins}`);
  if (v.screen === 'RESULTS' && !v.results === !v.levelResults)
    throw new Error('RESULTS needs exactly one of results / levelResults');
  for (const k of Object.keys(s.levels))
    if (Number(k) > s.highestUnlocked && (s.levels[k]?.stars ?? 0) > 0)
      throw new Error(`level ${k} cleared but highestUnlocked ${s.highestUnlocked}`);
  // The in-memory save round-trips through JSON and validation.
  const round = parseSave(JSON.stringify(s));
  if (!round) throw new Error('in-memory save does not validate');
  // Each Endless run (seed + difficulty) is counted at most once (RULE-END-04, RULE-END-06).
  const runs = runsOf(w);
  for (const d of ['easy', 'medium', 'hard'] as const) {
    const delta = runs[d] - w.baseRuns[d];
    if (delta <= 0) continue;
    const run = app.session?.run ?? w.lastRun;
    const key = run ? `${run.config.seed}|${d}` : `?|${d}`;
    const seen = (w.counted.get(key) ?? 0) + delta;
    w.counted.set(key, seen);
    if (seen > 1) throw new Error(`run ${key} counted ${seen} times`);
  }
  w.baseRuns = runs;
  if (app.session) w.lastRun = app.session.run;
}

type Action = {
  name: string;
  weight: number;
  when?: readonly string[];
  run: (w: World, r: () => number) => Promise<void> | void;
};

const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;

const ACTIONS: Action[] = [
  {
    name: 'endless',
    when: ['HOME'],
    weight: 3,
    run: (w) => {
      if (w.app.fsm.state === 'HOME') w.app.endless();
    },
  },
  {
    name: 'resumeRun',
    when: ['HOME'],
    weight: 3,
    run: (w) => {
      if (w.app.fsm.state === 'HOME') w.app.resumeRun();
    },
  },
  {
    name: 'openLevels',
    when: ['HOME'],
    weight: 2,
    run: (w) => {
      w.app.openLevels();
    },
  },
  {
    name: 'playLevel',
    when: ['LEVEL_MAP', 'RESULTS'],
    weight: 2,
    run: (w, r) => {
      w.app.playLevel(
        1 + Math.floor(r() * Math.min(LEVEL_COUNT, w.store.get().highestUnlocked + 1)),
      );
    },
  },
  {
    name: 'levelsBack',
    when: ['LEVEL_MAP'],
    weight: 1,
    run: (w) => {
      w.app.levelsBack();
    },
  },
  {
    name: 'pause',
    when: ['GAME'],
    weight: 2,
    run: (w) => {
      w.app.pause();
    },
  },
  {
    name: 'resume',
    when: ['PAUSED'],
    weight: 3,
    run: (w) => {
      w.app.resume();
    },
  },
  {
    name: 'quit',
    when: ['PAUSED'],
    weight: 1,
    run: (w) => {
      w.app.quit();
    },
  },
  {
    name: 'restart',
    when: ['PAUSED'],
    weight: 1,
    run: (w) => {
      w.app.restart();
    },
  },
  {
    name: 'playAgain',
    when: ['RESULTS'],
    weight: 1,
    run: (w) => {
      w.app.playAgain();
    },
  },
  {
    name: 'home',
    when: ['RESULTS', 'SETTINGS'],
    weight: 1,
    run: (w) => {
      w.app.home();
    },
  },
  {
    name: 'back',
    weight: 1,
    run: (w) => {
      w.app.back();
    },
  },
  {
    name: 'nextLevel',
    when: ['RESULTS'],
    weight: 1,
    run: (w) => {
      w.app.nextLevel();
    },
  },
  {
    name: 'retryLevel',
    when: ['RESULTS'],
    weight: 1,
    run: (w) => {
      w.app.retryLevel();
    },
  },
  {
    name: 'toMap',
    when: ['RESULTS'],
    weight: 1,
    run: (w) => {
      w.app.toMap();
    },
  },
  {
    name: 'continueRun',
    when: ['RESULTS'],
    weight: Number(process.env['QA_T2_CONT'] ?? 6),
    run: (w) => {
      if (w.app.continueRun()) STATS.set('continued', (STATS.get('continued') ?? 0) + 1);
    },
  },
  {
    name: 'buyAbility',
    when: ['GAME'],
    weight: 1,
    run: (w) => {
      w.app.buyAbility();
    },
  },
  {
    name: 'swapAbility',
    when: ['GAME'],
    weight: 1,
    run: (w) => {
      w.app.swapAbility();
    },
  },
  {
    name: 'watchAd',
    weight: 1,
    run: async (w, r) => {
      w.platform.ads.ready = r() < 0.5;
      await w.app.watchAd();
    },
  },
  {
    name: 'shop',
    when: ['HOME'],
    weight: 1,
    run: (w, r) => {
      w.app.openShop();
      w.app.buy(pick(r, ['ball.yinyang', 'trail.spark', 'theme.ember', 'ball.nope']));
      w.app.equip(pick(r, ['ball.classic', 'ball.yinyang']));
      w.app.closeShop();
    },
  },
  {
    name: 'settings',
    when: ['HOME', 'PAUSED'],
    weight: 1,
    run: (w) => {
      w.app.openSettings();
    },
  },
  {
    name: 'closeSettings',
    when: ['SETTINGS'],
    weight: 1,
    run: (w) => {
      w.app.closeSettings();
    },
  },
  {
    name: 'updateSettings',
    weight: 1,
    run: (w, r) => {
      w.app.updateSettings({
        difficulty: pick(r, ['easy', 'medium', 'hard'] as const),
        reducedMotion: r() < 0.3,
        aimGuide: pick(r, ['short', 'long'] as const),
      });
    },
  },
  {
    name: 'import',
    when: ['SETTINGS'],
    weight: 1,
    run: (w, r) => {
      if (w.app.fsm.state !== 'SETTINGS') return;
      const s = structuredClone(w.store.get());
      s.coins = Math.floor(r() * 1000);
      w.app.importCode(r() < 0.8 ? encodeSave(s) : 'BB1.garbage.00000000');
    },
  },
  {
    name: 'reset',
    when: ['SETTINGS'],
    weight: 1,
    run: (w) => {
      if (w.app.fsm.state === 'SETTINGS') w.app.resetProgress();
    },
  },
  {
    name: 'tours',
    weight: 1,
    run: (w, r) => {
      w.app.finishTour(pick(r, ['home', 'game'] as const));
      if (r() < 0.1) w.app.replayTour();
    },
  },
  {
    name: 'background',
    weight: 2,
    run: (w) => {
      w.platform.lifecycle.background();
    },
  },
  {
    name: 'foreground',
    weight: 2,
    run: (w) => {
      w.platform.lifecycle.foreground();
    },
  },
  {
    name: 'advance',
    weight: 3,
    run: (w, r) => {
      w.clock.advance(Math.floor(r() * 1500));
    },
  },
  {
    name: 'kill',
    weight: 1,
    run: async (w) => {
      await relaunch(w, false);
    },
  },
  {
    name: 'killAfterBackground',
    weight: 1,
    run: async (w) => {
      await relaunch(w, true);
    },
  },
  {
    // Make the current turn a loser so post-loss paths (results, Continue, resume) get exercised.
    name: 'doom',
    when: ['GAME'],
    weight: 3,
    run: (w) => {
      const s = w.app.session;
      if (w.app.fsm.state !== 'GAME' || !s || s.run.state.phase !== 'AIMING') return;
      const st = s.run.state;
      for (let c = 0; c < 9; c++) {
        const i = (st.offRows + 10) * 9 + c;
        if (st.grid[i]?.kind === 'empty') {
          st.grid[i] = {
            kind: 'block',
            id: 90_000 + c,
            type: 'square',
            hp: 999,
            maxHp: 999,
            shape: 'square',
          };
          break;
        }
      }
    },
  },
  {
    name: 'intents',
    when: ['GAME'],
    weight: 8,
    run: (w, r) => {
      const s = w.app.session;
      if (w.app.fsm.state !== 'GAME' || !s) return;
      const n = 1 + Math.floor(r() * 6);
      for (let i = 0; i < n; i++) {
        const t = pick(r, [
          'AimStep',
          'AimNudge',
          'Fire',
          'PlaceMode',
          'CursorMove',
          'Place',
          'Rotate',
          'TakeBack',
          'Turbo',
          'Recall',
          'Ability',
          'AimCancel',
        ] as const);
        switch (t) {
          case 'AimStep':
            s.input.handle({ t, n: Math.floor(r() * 400) - 200 });
            break;
          case 'AimNudge':
            s.input.handle({ t, deg: r() * 10 - 5 });
            break;
          case 'PlaceMode':
            s.input.handle({ t, on: r() < 0.7 });
            break;
          case 'CursorMove':
            s.input.handle({ t, dx: Math.floor(r() * 5) - 2, dy: Math.floor(r() * 5) - 2 });
            break;
          default:
            s.input.handle({ t });
            break;
        }
      }
    },
  },
  {
    name: 'frames',
    when: ['GAME'],
    weight: 8,
    run: (w, r) => {
      // Ticks + endFrame as the loop would, with clock time passing (finale timers).
      const n = 1 + Math.floor(r() * 400);
      for (let i = 0; i < n; i++) {
        const s = w.app.session;
        if (!s || w.app.fsm.state !== 'GAME') return;
        for (let k = 0; k < 4; k++) s.step();
        s.endFrame();
        w.clock.advance(16);
      }
    },
  },
];

export const STATS = new Map<string, number>();
function choose(r: () => number, screen: string): Action {
  const ok = ACTIONS.filter((a) => !a.when || a.when.includes(screen));
  let x = r() * ok.reduce((t, a) => t + a.weight, 0);
  for (const a of ok) {
    x -= a.weight;
    if (x < 0) return a;
  }
  return ok[0] as Action;
}

export async function fuzzOne(
  seed: number,
  steps: number,
): Promise<{ ok: true } | { ok: false; error: string; trace: string[] }> {
  const r = prng(seed);
  const clock = new FakeClock(Date.UTC(2026, 11, 10));
  const platform = createFakePlatform({ clock, seed });
  let n = seed;
  platform.randomSeed = () => (n = (n * 1103515245 + 12345) >>> 0);
  const store = new SaveStore(platform.storage, clock, {
    ...defaultSave('2026-12-10T00:00:00.000Z'),
    coins: 400,
    highestUnlocked: 12,
  });
  const logs: string[] = [];
  const w: World = {
    clock,
    platform,
    store,
    app: undefined as unknown as AppController,
    counted: new Map(),
    lastRun: null,
    baseRuns: { easy: 0, medium: 0, hard: 0 },
    trace: [],
    logs,
  };
  w.app = makeApp(w, store);
  for (let i = 0; i < steps; i++) {
    const a = choose(r, w.app.fsm.state);
    w.trace.push(`${a.name}@${w.app.fsm.state}`);
    try {
      // Import and reset replace the counted history: rebase the run counter.
      const before = a.name === 'import' || a.name === 'reset';
      await a.run(w, r);
      if (before) {
        w.baseRuns = runsOf(w);
        w.counted.clear();
      }
      checkInvariants(w);
      const st = w.app.fsm.state;
      STATS.set(`${a.name}->${st}`, (STATS.get(`${a.name}->${st}`) ?? 0) + 1);
    } catch (e) {
      return {
        ok: false,
        error: e instanceof Error ? e.message : String(e),
        trace: w.trace.slice(-25),
      };
    }
  }
  // Final: after a background + kill, what's on disk is what was in memory.
  try {
    const mem = JSON.stringify({ ...w.store.get(), updatedAt: '' });
    await relaunch(w, true);
    const disk = JSON.stringify({ ...w.store.get(), updatedAt: '' });
    if (mem !== disk)
      return {
        ok: false,
        error: 'save on disk differs from memory after background',
        trace: w.trace.slice(-25),
      };
    if (!platform.storage.data.has(SAVE_KEY) && w.trace.length > 50)
      return { ok: false, error: 'nothing ever written', trace: [] };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
      trace: w.trace.slice(-25),
    };
  }
  return { ok: true };
}

/** Findings already filed in qa/findings/T2.md: reported, but they don't fail the run. */
const KNOWN: readonly [RegExp, string][] = [[/^run \d+\|\w+ counted \d+ times$/, 'QA-T2-01']];
const STRICT = process.env['QA_T2_STRICT'] === '1';

const SEEDS = Number(process.env['QA_T2_SEEDS'] ?? 40);
const STEPS = Number(process.env['QA_T2_STEPS'] ?? 300);

describe('QA-T2 App fuzzer', () => {
  it(`QA-T2-FUZZ ${SEEDS} seeds × ${STEPS} steps hold the app invariants`, async () => {
    const failures: string[] = [];
    const knownHits = new Map<string, number>();
    const byError = new Map<string, number>();
    for (let seed = 1; seed <= SEEDS; seed++) {
      const res = await fuzzOne(seed, STEPS);
      if (!res.ok) {
        const known = KNOWN.find(([re]) => re.test(res.error));
        if (known && !STRICT) {
          knownHits.set(known[1], (knownHits.get(known[1]) ?? 0) + 1);
          continue;
        }
        const key = res.error.replace(/\d+/g, 'N');
        byError.set(key, (byError.get(key) ?? 0) + 1);
        if ((byError.get(key) ?? 0) <= 2)
          failures.push(`seed ${seed}: ${res.error}\n  ${res.trace.join(' → ')}`);
      }
    }
    if (process.env['QA_T2_STATS'])
      throw new Error(
        [...STATS]
          .filter(([k]) =>
            /continued|resumeRun->GAME|frames->RESULTS|kill|import->|reset->/.test(k),
          )
          .map(([k, c]) => `${k} ${c}`)
          .join('\n'),
      );
    const summary = [...byError].map(([k, c]) => `${c}× ${k}`).join('\n');
    if (knownHits.size)
      console.warn(
        `known findings hit: ${[...knownHits].map(([k, c]) => `${k} ×${c}`).join(', ')}`,
      );
    expect(failures, `${summary}\n\n${failures.join('\n\n')}`).toEqual([]);
  }, 600_000);
});
