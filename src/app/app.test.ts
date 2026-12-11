import { describe, expect, it, vi } from 'vitest';
import { FakeClock } from '../../tests/support/fakes';
import { resolve } from '../../tests/support/index';
import { stateHash, type Placement } from '../core/index';
import { decodeSave, encodeSave } from '../meta/exportCode';
import { SAVE_KEY, SaveStore, STARTING_COINS, defaultSave, type SaveV6 } from '../meta/save';
import { createFakePlatform } from '../platform/fake';
import { AD_DAILY_CAP, AD_KEY, AppController, FINALE_MS } from './app';

function setup(save?: Partial<SaveV6>, today = () => '2026-12-06') {
  const clock = new FakeClock(Date.UTC(2026, 11, 6));
  const platform = createFakePlatform({ clock, seed: 42 });
  const store = new SaveStore(platform.storage, clock, {
    ...defaultSave(new Date(clock.now()).toISOString()),
    ...save,
  });
  const app = new AppController({ platform, store, dev: true, log: () => undefined, today });
  app.boot();
  return { app, platform, store, clock };
}

describe('app shell (Tech Spec §7.4)', () => {
  it('FSM-02 background during GAME → PAUSED and the save is flushed', async () => {
    const { app, platform, store } = setup();
    app.startEndless();
    expect(app.fsm.state).toBe('GAME');
    const writes = platform.storage.writesTo(SAVE_KEY);
    platform.lifecycle.background();
    expect(app.fsm.state).toBe('PAUSED');
    await store.idle();
    expect(platform.storage.writesTo(SAVE_KEY)).toBe(writes + 1);
  });

  it('FSM-02 background on Home flushes without changing screen', async () => {
    const { app, platform, store } = setup();
    app.updateSettings({ sound: true });
    platform.lifecycle.background();
    expect(app.fsm.state).toBe('HOME');
    await store.idle();
    expect(platform.storage.writesTo(SAVE_KEY)).toBe(1);
    expect(store.get().settings.sound).toBe(true);
  });

  it('FSM-03 foreground stays PAUSED (never auto-resumes)', () => {
    const { app, platform } = setup();
    app.startEndless();
    platform.lifecycle.background();
    platform.lifecycle.foreground();
    expect(app.fsm.state).toBe('PAUSED');
    app.resume();
    expect(app.fsm.state).toBe('GAME');
  });

  it('starting endless saves the turn-1 snapshot as activeRun and uses the platform seed', () => {
    const { app, store } = setup();
    app.startEndless();
    const s = app.session;
    if (!s) throw new Error('no session');
    expect(s.run.config.seed).toBe(42);
    expect(store.get().activeRun?.hash).toBe(stateHash(s.run));
    expect(app.view().hasActiveRun).toBe(true);
  });

  it('a finished turn replaces activeRun with the new turn snapshot', () => {
    const { app, store } = setup();
    app.startEndless();
    const s = app.session;
    if (!s) throw new Error('no session');
    s.input.handle({ t: 'Fire' });
    resolve(s.run);
    s.endFrame();
    expect(s.run.state.turn).toBe(2);
    expect(store.get().activeRun?.turn).toBe(2);
    expect(store.get().activeRun?.hash).toBe(stateHash(s.run));
  });

  it('quit from pause keeps the snapshot; resume restores the identical run', () => {
    const { app } = setup();
    app.startEndless();
    const hash = stateHash(app.session?.run ?? fail());
    app.pause();
    app.quit();
    expect(app.fsm.state).toBe('HOME');
    expect(app.view().hasActiveRun).toBe(true);
    expect(app.resumeRun()).toBe(true);
    expect(app.fsm.state).toBe('GAME');
    expect(stateHash(app.session?.run ?? fail())).toBe(hash);
  });

  it('a stored snapshot that fails to restore is dropped', () => {
    const { app, store } = setup();
    app.startEndless();
    const snap = store.get().activeRun ?? fail();
    app.pause();
    app.quit();
    store.update((s) => {
      s.activeRun = { ...snap, hash: '0000000000000000' };
    });
    expect(app.resumeRun()).toBe(false);
    expect(app.fsm.state).toBe('HOME');
    expect(store.get().activeRun).toBeNull();
  });

  it('losing an endless run records score/best, clears activeRun and shows results', () => {
    const { app, store, clock } = setup({
      endless: { best: 3, runs: 4, bestMedium: 0, runsMedium: 0, bestHard: 0, runsHard: 0 },
    });
    app.startEndless();
    const s = app.session ?? fail();
    // Fill row 9 with a block that cannot be cleared this turn.
    const grid = s.run.state.grid;
    grid[11 * 9 + 0] = {
      kind: 'block',
      id: 999,
      type: 'square',
      hp: 9999,
      maxHp: 9999,
      shape: 'square',
    };
    s.input.handle({ t: 'AimStep', n: -160 });
    s.input.handle({ t: 'Fire' });
    resolve(s.run);
    s.endFrame();
    expect(s.run.state.phase).toBe('LOST');
    clock.advance(FINALE_MS.lost);
    expect(app.fsm.state).toBe('RESULTS');
    expect(app.view().results).toEqual({ score: 1, best: 3, newBest: false, coins: 0 });
    expect(store.get().endless).toEqual({
      best: 3,
      runs: 5,
      bestMedium: 0,
      runsMedium: 0,
      bestHard: 0,
      runsHard: 0,
    });
    expect(store.get().activeRun).toBeNull();
  });

  it('restart from pause starts a fresh run; settings from pause return to pause', () => {
    const { app } = setup();
    app.startEndless();
    const first = app.session;
    app.pause();
    app.openSettings();
    expect(app.fsm.state).toBe('SETTINGS');
    app.closeSettings();
    expect(app.fsm.state).toBe('PAUSED');
    app.restart();
    expect(app.fsm.state).toBe('GAME');
    expect(app.session).not.toBe(first);
  });
});

describe('no pre-run sheet (UI-14, RULE-ABL-01)', () => {
  it('UI-14 the Core and a level start at once with the last ability used', () => {
    const one = setup();
    one.app.endless();
    expect(one.app.fsm.state).toBe('GAME');
    expect(one.app.session?.run.config.ability).toBe('powerShot');
    expect(one.app.swapAbility()).toBe(false); // only one unlocked

    const two = setup({
      abilitiesUnlocked: ['powerShot', 'shockwave', 'pierce'],
      highestUnlocked: 5,
    });
    two.store.update((s) => {
      s.settings.lastAbility = 'pierce';
    });
    two.app.openLevels();
    expect(two.app.playLevel(2)).toBe(true);
    expect(two.app.fsm.state).toBe('GAME');
    expect(two.app.session?.run.config.ability).toBe('pierce');
  });

  it('UI-14 swapAbility on turn 1 cycles the unlocked abilities on the same board and keeps the placed piece', () => {
    const { app, store } = setup({ abilitiesUnlocked: ['powerShot', 'shockwave'] });
    app.nextSeed = 5;
    app.endless();
    const s0 = app.session ?? fail();
    const seed = s0.run.config.seed;
    const piece = s0.run.pieceQueue()[0] ?? fail();
    const at = { row: 5, col: 1 };
    const placed: Placement =
      piece === 'mirror'
        ? { type: 'mirror', at, dir: '/' }
        : piece === 'portal'
          ? { type: 'portal', entry: at, exit: { row: 6, col: 7 } }
          : { type: piece, at };
    expect(s0.run.setPlacement(placed).ok).toBe(true);
    expect(app.view().canSwapAbility).toBe(true);
    expect(app.swapAbility()).toBe(true);
    const s1 = app.session ?? fail();
    expect(s1.run.config.ability).toBe('shockwave');
    expect(s1.run.config.seed).toBe(seed);
    expect(s1.run.state.pieces.tentative).toEqual(s0.run.state.pieces.tentative);
    expect(s1.run.state.grid).toEqual(s0.run.state.grid);
    expect(store.get().settings.lastAbility).toBe('shockwave');
    expect(app.fsm.state).toBe('GAME');
    expect(app.swapAbility()).toBe(true);
    expect(app.session?.run.config.ability).toBe('powerShot');
    // After the first shot it is locked in.
    const s2 = app.session ?? fail();
    s2.run.state.turn = 2;
    expect(app.view().canSwapAbility).toBe(false);
    expect(app.swapAbility()).toBe(false);
  });

  it('UI-14 swapping also works on the first turn of a Medium run (it starts at turn 10)', () => {
    const { app, store } = setup({ abilitiesUnlocked: ['powerShot', 'pierce'] });
    store.update((s) => {
      s.settings.difficulty = 'medium';
    });
    app.endless();
    expect(app.session?.run.state.turn).toBe(10);
    expect(app.view().canSwapAbility).toBe(true);
    expect(app.swapAbility()).toBe(true);
    expect(app.session?.run.config.ability).toBe('pierce');
    expect(app.session?.run.state.turn).toBe(10);
  });
});

describe('menu Back (UI-08)', () => {
  it('UI-08 Back leaves Settings, resumes from Pause, and goes Home from Results', () => {
    const { app } = setup();
    app.openSettings();
    app.back();
    expect(app.fsm.state).toBe('HOME');
    app.back(); // Home: nothing
    expect(app.fsm.state).toBe('HOME');
    app.startEndless();
    app.pause();
    app.back();
    expect(app.fsm.state).toBe('GAME');
  });
});

describe('run finale (GDD §11)', () => {
  it('FSM-05 a won or lost run holds the Game screen for the finale, then shows results; progress is saved at once; no pause in between; Reduced motion skips it', () => {
    expect(FINALE_MS.won).toBeGreaterThan(0);
    expect(FINALE_MS.lost).toBeGreaterThan(0);
    const { app, store, clock, platform } = setup();
    app.openLevels();
    app.playLevel(1);
    const s = app.session ?? fail();
    s.input.handle({ t: 'Fire' });
    resolve(s.run);
    s.endFrame();
    expect(app.fsm.state).toBe('GAME');
    expect(app.view().finale).toBe('won');
    expect(store.get().highestUnlocked).toBe(2);
    app.pause();
    platform.lifecycle.background();
    expect(app.fsm.state).toBe('GAME');
    clock.advance(FINALE_MS.won - 1);
    expect(app.fsm.state).toBe('GAME');
    clock.advance(1);
    expect(app.fsm.state).toBe('RESULTS');
    expect(app.view().finale).toBeNull();

    app.updateSettings({ reducedMotion: true });
    app.retryLevel();
    const r = app.session ?? fail();
    r.input.handle({ t: 'Fire' });
    resolve(r.run);
    r.endFrame();
    expect(app.fsm.state).toBe('RESULTS');
  });
});

describe('levels flow (FSM-04)', () => {
  /** Level 1 is an open shot: straight up from the start sinks the Core on turn 1. */
  const sinkLevel = (app: AppController, clock: FakeClock): void => {
    const s = app.session ?? fail();
    s.input.handle({ t: 'Fire' });
    resolve(s.run);
    s.endFrame();
    clock.advance(FINALE_MS.won);
  };

  it('FSM-04 Home → Levels → level 1 starts a level run and leaves the Endless snapshot alone', () => {
    const { app, store } = setup();
    app.startEndless();
    const endless = store.get().activeRun ?? fail();
    app.pause();
    app.quit();
    app.openLevels();
    expect(app.fsm.state).toBe('LEVEL_MAP');
    const map = app.view().levelMap;
    expect(map.levels).toHaveLength(500);
    expect(map.levels[0]).toEqual({ id: 1, title: 'Sink the Core', stars: 0, unlocked: true });
    expect(map.levels[1]?.unlocked).toBe(false);
    expect(app.playLevel(2)).toBe(false); // locked
    expect(app.fsm.state).toBe('LEVEL_MAP');
    expect(app.playLevel(1)).toBe(true);
    expect(app.fsm.state).toBe('GAME');
    const run = app.session?.run ?? fail();
    expect(run.config.mode.kind).toBe('level');
    expect(app.view().level).toBe(1);
    expect(store.get().activeRun).toEqual(endless);
    app.levelsBack(); // only from the map
    expect(app.fsm.state).toBe('GAME');
  });

  it('LVL-09 a save that cleared the old last level opens the next one on boot', () => {
    const levels: SaveV6['levels'] = {};
    for (let id = 1; id <= 100; id++) levels[String(id)] = { stars: 3, bestTurns: 2 };
    const { app, store } = setup({ highestUnlocked: 100, levels });
    expect(store.get().highestUnlocked).toBe(101);
    app.openLevels();
    expect(app.view().levelMap.levels[100]?.unlocked).toBe(true);
    expect(app.view().levelMap.levels[99]?.stars).toBe(3);
  });

  it('FSM-04 sinking the Core records stars and coins, unlocks the next level, and Next plays it', () => {
    const { app, store, clock } = setup();
    app.openLevels();
    app.playLevel(1);
    sinkLevel(app, clock);
    expect(app.fsm.state).toBe('RESULTS');
    expect(app.view().results).toBeNull();
    expect(app.view().levelResults).toEqual({
      level: 1,
      title: 'Sink the Core',
      won: true,
      stars: 3,
      turns: 1,
      coins: 20,
      reason: null,
      hasNext: true,
      unlocked: null,
    });
    expect(store.get().levels['1']).toEqual({ stars: 3, bestTurns: 1 });
    expect(store.get().highestUnlocked).toBe(2);
    // Level coins, plus First Core's 10 achievement coins (GC-06).
    expect(store.get().coins).toBe(STARTING_COINS + 20 + 10);
    expect(store.get().activeRun).toBeNull();
    app.nextLevel();
    expect(app.fsm.state).toBe('GAME');
    const mode = app.session?.run.config.mode;
    expect(mode?.kind === 'level' ? mode.level.id : 0).toBe(2);
  });

  it('FSM-04 a loss shows the reason and changes no progress; Retry restarts, Map returns', () => {
    const { app, store, clock } = setup();
    app.openLevels();
    app.playLevel(1);
    const s = app.session ?? fail();
    const grid = s.run.state.grid;
    const steel = { kind: 'block', id: 900, type: 'steel', hp: Infinity, maxHp: Infinity } as const;
    grid[5 * 9 + 4] = { ...steel, shape: 'square' };
    grid[11 * 9 + 0] = {
      kind: 'block',
      id: 901,
      type: 'square',
      hp: 99,
      maxHp: 99,
      shape: 'square',
    };
    s.input.handle({ t: 'Fire' });
    resolve(s.run);
    s.endFrame();
    clock.advance(FINALE_MS.lost);
    expect(app.fsm.state).toBe('RESULTS');
    expect(app.view().levelResults).toMatchObject({ level: 1, won: false, reason: 'crushed' });
    expect(store.get().highestUnlocked).toBe(1);
    expect(store.get().levels).toEqual({});
    app.retryLevel();
    expect(app.fsm.state).toBe('GAME');
    expect(app.session).not.toBe(s);
    expect(app.session?.run.state.turn).toBe(1);
    app.pause();
    app.restart(); // restarts the same level
    expect(app.session?.run.config.mode.kind).toBe('level');
    sinkLevel(app, clock);
    app.toMap();
    expect(app.fsm.state).toBe('LEVEL_MAP');
    expect(app.view().levelMap.levels[0]?.stars).toBe(3);
    app.back();
    expect(app.fsm.state).toBe('HOME');
  });

  it('FSM-04 clearing level 10 unlocks Shockwave; the next level starts straight away with it', () => {
    const { app, store, clock } = setup({ highestUnlocked: 10 });
    app.openLevels();
    app.playLevel(10);
    const s = app.session ?? fail();
    // Sink it directly: put the Core in the ball's path.
    s.run.state.grid = s.run.state.grid.map((c) => (c.kind === 'core' ? { kind: 'empty' } : c));
    s.run.state.grid[(9 + s.run.state.offRows) * 9 + 4] = { kind: 'core', id: 950, golden: false };
    sinkLevel(app, clock);
    expect(app.view().levelResults).toMatchObject({ won: true, unlocked: 'Shockwave unlocked!' });
    expect(store.get().abilitiesUnlocked).toEqual(['powerShot', 'shockwave']);
    app.toMap();
    expect(store.get().settings.lastAbility).toBe('shockwave');
    app.playLevel(3);
    expect(app.fsm.state).toBe('GAME');
    expect(app.session?.run.config.ability).toBe('shockwave');
    const mode = app.session?.run.config.mode;
    expect(mode?.kind === 'level' ? mode.level.id : 0).toBe(3);
  });

  it('FSM-04 Back to menu from a level goes Home and Resume still offers the Endless run only', () => {
    const { app, store } = setup();
    app.openLevels();
    app.playLevel(1);
    app.pause();
    app.quit();
    expect(app.fsm.state).toBe('HOME');
    expect(store.get().activeRun).toBeNull();
    expect(app.view().hasActiveRun).toBe(false);
  });
});

function fail(): never {
  throw new Error('missing');
}

describe('M6 economy, shop, import and reset in the app', () => {
  it('ECO-07 an Endless loss adds floor(score/5) + 2 × collected coins and shows them', () => {
    const { app, store, clock } = setup({ coins: 10 });
    app.startEndless();
    const s = app.session ?? fail();
    s.run.state.grid[11 * 9 + 0] = {
      kind: 'block',
      id: 999,
      type: 'square',
      hp: 99,
      maxHp: 99,
      shape: 'square',
    };
    s.run.state.coinsThisRun = 4;
    s.input.handle({ t: 'AimStep', n: -160 });
    s.input.handle({ t: 'Fire' });
    resolve(s.run);
    s.endFrame();
    clock.advance(FINALE_MS.lost);
    expect(app.fsm.state).toBe('RESULTS');
    const earned = Math.floor(1 / 5) + 2 * s.run.state.coinsThisRun;
    expect(earned).toBeGreaterThanOrEqual(4);
    expect(app.view().results?.coins).toBe(earned);
    expect(store.get().coins).toBe(10 + earned);
  });

  it('UI-22 shop flow: Home → Shop → buy/equip → Home; purchases persist at once', async () => {
    const { app, store, platform } = setup({ coins: 400 });
    app.openShop();
    expect(app.fsm.state).toBe('SHOP');
    expect(app.buy('ball.gold')).toBe('INSUFFICIENT_COINS');
    expect(app.buy('ball.cherry')).toBeNull();
    expect(app.view().coins).toBe(350);
    expect(app.view().cosmetics.equipped.ball).toBe('ball.cherry');
    expect(app.buy('theme.ember')).toBeNull();
    expect(app.view().settings.theme).toBe('ember');
    expect(app.equip('ball.classic')).toBeNull();
    expect(app.equip('trail.comet')).toBe('NOT_OWNED');
    await store.idle();
    const saved = JSON.parse(platform.storage.data.get(SAVE_KEY) ?? 'null') as SaveV6;
    expect(saved.coins).toBe(50);
    expect(saved.cosmetics.owned).toContain('theme.ember');
    expect(saved.cosmetics.equipped.ball).toBe('ball.classic');
    app.back();
    expect(app.fsm.state).toBe('HOME');
    app.openShop();
    app.closeShop();
    expect(app.fsm.state).toBe('HOME');
  });

  it('SAV-07 SAV-19 app import replaces the save but keeps the device coins and active run; bad codes change nothing', async () => {
    const { app, store } = setup({ coins: 5 });
    app.startEndless();
    app.pause();
    app.quit();
    const run = store.get().activeRun;
    expect(run).not.toBeNull();
    const other = defaultSave('2026-12-01T00:00:00.000Z');
    other.coins = 777;
    other.settings.theme = 'sand';
    const code = encodeSave(other);
    expect(app.importCode('nonsense')).toBe('PREFIX');
    expect(store.get().coins).toBe(5);
    expect(app.importCode(code)).toBeNull();
    expect(store.get().coins).toBe(5);
    expect(store.get().settings.theme).toBe('sand');
    expect(store.get().activeRun).toEqual(run);
    expect(decodeSave(app.exportCode())).toMatchObject({ ok: true, value: { coins: 5 } });
    await store.idle();
  });

  it('SAV-14 app import keeps the device onboarding flags', () => {
    const { app, store } = setup({ onboarding: { home: true, game: true } });
    const other = defaultSave('2026-12-01T00:00:00.000Z');
    other.coins = 9;
    other.endless.best = 12;
    expect(app.importCode(encodeSave(other))).toBeNull();
    expect(store.get().endless.best).toBe(12);
    expect(store.get().onboarding).toEqual({ home: true, game: true });
  });

  it('SAV-20 an imported save that lists an ability twice shows no dead swap chip', () => {
    const { app } = setup();
    const other = defaultSave('2026-12-01T00:00:00.000Z');
    other.abilitiesUnlocked = ['powerShot', 'powerShot'];
    expect(app.importCode(encodeSave(other))).toBeNull();
    app.startEndless();
    expect(app.canSwapAbility()).toBe(false);
  });

  it('SAV-25 Reset progress stamps createdAt with the wall clock', async () => {
    const clock = new FakeClock(12_345, Date.UTC(2026, 11, 10, 9, 0, 0));
    const platform = createFakePlatform({ clock, seed: 42 });
    const store = new SaveStore(platform.storage, clock, defaultSave('2026-12-01T00:00:00.000Z'));
    const app = new AppController({ platform, store, dev: true, log: () => undefined });
    app.boot();
    app.resetProgress();
    expect(store.get().createdAt).toBe('2026-12-10T09:00:00.000Z');
    await store.idle();
  });

  it('TOUR-01 the Home tour shows on a fresh save, the game tour on the first run, each once', async () => {
    const { app, platform, store } = setup();
    expect(app.view().tour).toBe('home');
    const writes = platform.storage.writesTo(SAVE_KEY);
    app.finishTour('home');
    expect(app.view().tour).toBeNull();
    expect(store.get().onboarding.home).toBe(true);
    await store.idle();
    // Finishing a tour is written at once, not debounced.
    expect(platform.storage.writesTo(SAVE_KEY)).toBe(writes + 1);
    app.startEndless();
    expect(app.view().tour).toBe('game');
    app.pause();
    expect(app.view().tour).toBeNull();
    app.resume();
    expect(app.view().tour).toBe('game');
    app.finishTour('game');
    expect(app.view().tour).toBeNull();
    expect(store.get().onboarding).toEqual({ home: true, game: true });
    app.pause();
    app.quit();
    expect(app.view().tour).toBeNull();
  });

  it('TOUR-01 Replay tour clears both flags and goes Home from Settings', () => {
    const { app, store } = setup({ onboarding: { home: true, game: true } });
    expect(app.view().tour).toBeNull();
    app.openSettings();
    app.replayTour();
    expect(app.fsm.state).toBe('HOME');
    expect(store.get().onboarding).toEqual({ home: false, game: false });
    expect(app.view().tour).toBe('home');
  });

  it('SAV-12 app reset clears progress, keeps settings and shows a toast', () => {
    const { app, store } = setup({
      coins: 50,
      endless: { best: 9, runs: 3, bestMedium: 0, runsMedium: 0, bestHard: 0, runsHard: 0 },
    });
    app.updateSettings({ sound: true });
    app.openSettings();
    app.resetProgress();
    expect(store.get().coins).toBe(STARTING_COINS);
    expect(store.get().endless).toEqual({
      best: 0,
      runs: 0,
      bestMedium: 0,
      runsMedium: 0,
      bestHard: 0,
      runsHard: 0,
    });
    expect(store.get().settings.sound).toBe(true);
    expect(app.view().toast).toBe('Progress reset');
    expect(app.fsm.state).toBe('SETTINGS');
  });
});

describe('playtest fixes before M8 (GDD §8, §9.1, §13)', () => {
  /** Start Endless and lose it on turn 1 (an S99 in row 11 that can't be cleared). */
  function loseEndless(app: AppController, clock: FakeClock): void {
    const s = app.session ?? fail();
    // A Golden Core would clear the killer's row: take any out.
    const g = s.run.state.grid;
    for (let i = 0; i < g.length; i++) if (g[i]?.kind === 'core') g[i] = { kind: 'empty' };
    s.run.state.grid[(s.run.state.offRows + 10) * 9 + 0] = {
      kind: 'block',
      id: 999,
      type: 'square',
      hp: 99,
      maxHp: 99,
      shape: 'square',
    };
    s.input.handle({ t: 'AimStep', n: -160 });
    s.input.handle({ t: 'Fire' });
    resolve(s.run);
    s.endFrame();
    expect(s.run.state.phase).toBe('LOST');
    clock.advance(FINALE_MS.lost);
    expect(app.fsm.state).toBe('RESULTS');
  }

  it('FSM-06 Continue after an Endless loss: pays 50 coins, wipes the bottom rows, plays on; a later loss adds no second run', () => {
    const { app, store, clock } = setup({ coins: 120 });
    app.startEndless();
    loseEndless(app, clock);
    expect(store.get().endless.runs).toBe(1);
    expect(app.view().continueOffer).toEqual({ price: 50, adAvailable: false });
    expect(app.continueRun()).toBe(true);
    expect(app.fsm.state).toBe('GAME');
    expect(store.get().coins).toBe(70);
    const run = app.session?.run ?? fail();
    expect(run.state.phase).toBe('AIMING');
    expect(run.state.turn).toBe(2);
    expect(run.state.revives).toBe(1);
    expect(store.get().activeRun?.turn).toBe(2);
    // Lose again: same run, price doubles, no second run counted.
    loseEndless(app, clock);
    expect(store.get().endless.runs).toBe(1);
    expect(app.view().continueOffer?.price).toBe(100);
    expect(app.continueRun()).toBe(false); // 70 coins < 100
    expect(app.fsm.state).toBe('RESULTS');
    // Levels never offer a continue.
    app.home();
    app.openLevels();
    app.playLevel(1);
    expect(app.view().continueOffer).toBeNull();
  });

  it('ECO-10 buying an uncharged ability spends its price (15, then 25) and arms it', () => {
    const { app, store } = setup({ coins: 30 });
    app.startEndless();
    expect(app.buyAbility()).toBe(true);
    expect(store.get().coins).toBe(15);
    const run = app.session?.run ?? fail();
    expect(run.state.pendingAbility).toBe('powerShot');
    expect(app.abilityPrice()).toBeNull(); // already armed
    run.fire({ x: 0, y: -1 });
    resolve(run);
    app.session?.endFrame();
    expect(app.abilityPrice()).toBe(25);
    expect(app.buyAbility()).toBe(false); // 15 < 25
    expect(store.get().coins).toBe(15);
    expect(run.state.pendingAbility).toBeNull();
  });

  it('ADS-01 a rewarded ad grants 25 coins only when watched to the end; no ad provider → no offer', async () => {
    const { app, store, platform, clock } = setup({ coins: 0 });
    app.startEndless();
    loseEndless(app, clock);
    expect(app.view().adAvailable).toBe(false);
    expect(await app.watchAd()).toBe(false);
    platform.ads.ready = true;
    expect(app.view().adAvailable).toBe(true);
    platform.ads.nextResult = false; // closed early
    expect(await app.watchAd()).toBe(false);
    expect(store.get().coins).toBe(0);
    expect(app.view().adAvailable).toBe(true); // closed early: still on offer
    platform.ads.nextResult = true;
    expect(await app.watchAd()).toBe(true);
    expect(store.get().coins).toBe(25);
  });

  it('ADS-02 a second tap while an ad is showing does nothing; one reward per Run over, Endless only', async () => {
    const { app, store, platform, clock } = setup({ coins: 500 });
    platform.ads.ready = true;
    // Not on Home, nor on level results.
    expect(app.view().adAvailable).toBe(false);
    expect(await app.watchAd()).toBe(false);
    expect(platform.ads.shown).toBe(0);
    app.startEndless();
    loseEndless(app, clock);
    expect(app.view().adAvailable).toBe(true);
    let finish: (watched: boolean) => void = () => undefined;
    platform.ads.showRewarded = () => {
      platform.ads.shown++;
      return new Promise<boolean>((r) => {
        finish = r;
      });
    };
    const first = app.watchAd();
    const second = app.watchAd(); // double tap
    expect(app.view().adAvailable).toBe(false); // hidden while it plays
    await vi.waitFor(() => {
      expect(platform.ads.shown).toBe(1);
    });
    finish(true);
    expect([await first, await second]).toEqual([true, false]);
    expect(platform.ads.shown).toBe(1);
    expect(store.get().coins).toBe(525);
    // Paid once on this Run over: the offer is gone until the next one.
    expect(app.view().adAvailable).toBe(false);
    expect(await app.watchAd()).toBe(false);
    expect(platform.ads.shown).toBe(1);
    platform.ads.showRewarded = () => {
      platform.ads.shown++;
      return Promise.resolve(true);
    };
    expect(app.continueRun()).toBe(true);
    expect(app.view().adAvailable).toBe(false); // in the game
    loseEndless(app, clock); // a new Run over
    expect(app.view().adAvailable).toBe(true);
    expect(await app.watchAd()).toBe(true);
  });

  it('ADS-02 at most AD_DAILY_CAP (5) rewarded ads a day, kept across launches, new day resets', async () => {
    expect(AD_DAILY_CAP).toBe(5);
    const { app, store, platform, clock } = setup({ coins: 0 }, () => '2026-12-06');
    await platform.storage.set(AD_KEY, JSON.stringify({ day: '2026-12-06', count: 4 }));
    platform.ads.ready = true;
    app.startEndless();
    loseEndless(app, clock);
    expect(await app.watchAd()).toBe(true);
    expect(JSON.parse((await platform.storage.get(AD_KEY)) ?? 'null')).toEqual({
      day: '2026-12-06',
      count: 5,
    });
    // A relaunch the same day: no more ads today.
    const again = new AppController({
      platform,
      store,
      dev: true,
      log: () => undefined,
      today: () => '2026-12-06',
    });
    again.boot();
    again.startEndless();
    loseEndless(again, clock);
    expect(await again.watchAd()).toBe(false);
    expect(again.view().adAvailable).toBe(false);
    expect(store.get().coins).toBe(25);
    // The next day the count starts over.
    const tomorrow = new AppController({
      platform,
      store,
      dev: true,
      log: () => undefined,
      today: () => '2026-12-07',
    });
    tomorrow.boot();
    tomorrow.startEndless();
    loseEndless(tomorrow, clock);
    expect(await tomorrow.watchAd()).toBe(true);
    expect(JSON.parse((await platform.storage.get(AD_KEY)) ?? 'null')).toEqual({
      day: '2026-12-07',
      count: 1,
    });
  });

  it('END-04 Endless starts at the chosen difficulty; each difficulty keeps its own best and runs', () => {
    const { app, store, clock } = setup({
      endless: { best: 40, runs: 3, bestMedium: 0, runsMedium: 0, bestHard: 0, runsHard: 0 },
    });
    expect(app.view().best).toBe(40);
    expect(app.view().runs).toBe(3);
    app.updateSettings({ difficulty: 'hard' });
    expect(app.view().best).toBe(0);
    expect(app.view().runs).toBe(0);
    app.startEndless();
    const run = app.session?.run ?? fail();
    expect(run.config.mode).toEqual({ kind: 'endless', difficulty: 'hard' });
    expect(run.state.turn).toBe(25);
    loseEndless(app, clock);
    expect(store.get().endless).toEqual({
      best: 40,
      runs: 3,
      bestMedium: 0,
      runsMedium: 0,
      bestHard: 25,
      runsHard: 1,
    });
    expect(app.view().results?.best).toBe(25);
    expect(app.view().runs).toBe(1);
  });
});

describe('QA batch 9: rules in the app shell', () => {
  it('ECO-12 the ability can’t be bought while the meter is full: abilityPrice is null, no coins spent', () => {
    const { app, store } = setup({ coins: 100 });
    app.startEndless();
    const run = app.session?.run ?? fail();
    run.state.meter.charge = 10 * run.state.ballCount;
    expect(app.abilityPrice()).toBeNull();
    expect(app.buyAbility()).toBe(false);
    expect(store.get().coins).toBe(100);
    expect(run.state.abilityBuys).toBe(0);
    expect(run.state.pendingAbility).toBeNull();
  });

  it('ECO-13 after five bought uses in a run the buy chip is gone: abilityPrice null, no coins spent', () => {
    const { app, store } = setup({ coins: 1000 });
    app.startEndless();
    const run = app.session?.run ?? fail();
    for (let i = 0; i < 5; i++) {
      run.state.meter.charge = 0;
      expect(app.buyAbility()).toBe(true);
      run.fire({ x: 0, y: -1 });
      resolve(run);
      app.session?.endFrame();
      if (run.state.phase !== 'AIMING') break;
    }
    expect(run.state.abilityBuys).toBe(5);
    expect(store.get().coins).toBe(1000 - (15 + 25 + 35 + 45 + 55));
    run.state.meter.charge = 0;
    expect(app.abilityPrice()).toBeNull();
    expect(app.buyAbility()).toBe(false);
    expect(store.get().coins).toBe(825);
  });

  it('FSM-11 Reset progress or Import from Settings opened in Pause ends the run and goes Home', () => {
    for (const how of ['reset', 'import'] as const) {
      const { app } = setup({ coins: 40 });
      app.startEndless();
      const code = app.exportCode();
      app.pause();
      app.openSettings();
      if (how === 'reset') app.resetProgress();
      else expect(app.importCode(code)).toBeNull();
      expect(app.session, how).toBeNull();
      expect(app.fsm.state, how).toBe('HOME');
      app.back();
      expect(app.fsm.state, how).toBe('HOME');
    }
    // From Home, Settings stays open as before (SAV-12).
    const { app } = setup();
    app.openSettings();
    app.resetProgress();
    expect(app.fsm.state).toBe('SETTINGS');
  });

  it('FSM-12 Pause › Restart keeps the run’s difficulty and ability, not the Home switch’s', () => {
    const { app } = setup({ abilitiesUnlocked: ['powerShot', 'pierce'] });
    app.updateSettings({ difficulty: 'medium' });
    app.startEndless('pierce');
    app.updateSettings({ difficulty: 'easy', lastAbility: 'powerShot' });
    app.pause();
    app.restart();
    const cfg = app.session?.run.config ?? fail();
    expect(cfg.mode).toEqual({ kind: 'endless', difficulty: 'medium' });
    expect(cfg.ability).toBe('pierce');
  });
});

describe('M8 rewards in the app: daily streak, free power-ups, achievement coins', () => {
  // A getter: tests change the onboarding flags in place.
  const seen = {
    get onboarding() {
      return { home: true, game: true };
    },
  };

  it('DLY-03 Home shows the Daily reward once per new day; Claim pays, flushes and hides it', async () => {
    let day = '2026-12-11';
    const { app, store, platform } = setup({ ...seen, coins: 0 }, () => day);
    expect(app.view().daily).toEqual({ day: 1, coins: 10, freeAbility: false });
    expect(await app.claimDaily()).toBe(true);
    expect(store.get().coins).toBe(10);
    expect(store.get().daily).toEqual({ day: 1, last: '2026-12-11' });
    expect((JSON.parse(platform.storage.data.get(SAVE_KEY) ?? '{}') as SaveV6).daily.day).toBe(1);
    expect(app.view().daily).toBeNull();
    expect(await app.claimDaily()).toBe(false);
    // The next day it shows again, with day 2.
    day = '2026-12-12';
    expect(app.view().daily).toEqual({ day: 2, coins: 15, freeAbility: false });
    // Only on Home, and never over the first-time Home tour.
    app.openShop();
    expect(app.view().daily).toBeNull();
    app.closeShop();
    store.update((x) => {
      x.onboarding.home = false;
    });
    expect(app.view().tour).toBe('home');
    expect(app.view().daily).toBeNull();
  });

  it('DLY-03 a day-7 card names the free power-up', () => {
    const { app } = setup({ ...seen, daily: { day: 6, last: '2026-12-05' } });
    expect(app.view().daily).toEqual({ day: 7, coins: 100, freeAbility: true });
  });

  it('DLY-03 DLY-04 a stored free power-up makes the ability free, counts as a buy and keeps the coin price', () => {
    const { app, store } = setup({ ...seen, coins: 100, freeAbilities: 1 });
    app.startEndless();
    expect(app.abilityPrice()).toBe(0);
    expect(app.freeAbility()).toBe(true);
    expect(app.buyAbility()).toBe(true);
    expect(store.get().coins).toBe(100);
    expect(store.get().freeAbilities).toBe(0);
    const run = app.session?.run ?? fail();
    expect(run.state.pendingAbility).toBe('powerShot');
    expect(run.state.abilityBuys).toBe(1);
    run.fire({ x: 0, y: -1 });
    resolve(run);
    app.session?.endFrame();
    // The next buy costs coins at the first price, not the second.
    expect(app.freeAbility()).toBe(false);
    expect(app.abilityPrice()).toBe(15);
  });

  it('GC-06 achievements already met pay out at launch, with a toast per achievement', async () => {
    const levels: SaveV6['levels'] = {};
    for (let id = 1; id <= 24; id++) levels[String(id)] = { stars: 1, bestTurns: 3 };
    const { app, store, platform } = setup({ ...seen, coins: 0, levels, highestUnlocked: 25 });
    expect(store.get().coins).toBe(30);
    expect(store.get().achievementsPaid).toEqual(['bb.ach.levels.1', 'bb.ach.levels.24']);
    await store.idle();
    expect((JSON.parse(platform.storage.data.get(SAVE_KEY) ?? '{}') as SaveV6).coins).toBe(30);
    expect(app.view().toast).toBe('First Core · +10 coins');
  });

  it('GC-06 an Endless run that reaches turn 50 pays Holding On once', () => {
    const { app, store, clock } = setup({ ...seen, coins: 0 });
    app.startEndless();
    const s = app.session ?? fail();
    s.run.state.turn = 50;
    s.run.state.grid[11 * 9 + 0] = {
      kind: 'block',
      id: 999,
      type: 'square',
      hp: 99,
      maxHp: 99,
      shape: 'square',
    };
    s.input.handle({ t: 'AimStep', n: -160 });
    s.input.handle({ t: 'Fire' });
    resolve(s.run);
    s.endFrame();
    clock.advance(FINALE_MS.lost);
    expect(store.get().gameCenter.easy).toBeGreaterThanOrEqual(50);
    expect(store.get().achievementsPaid).toContain('bb.ach.endless.50');
    const paidOnce = store.get().coins;
    app.playAgain();
    expect(store.get().coins).toBe(paidOnce);
  });

  it('GC-06 an import that brings cleared levels pays their achievements on this device', () => {
    const other = setup({ ...seen });
    other.store.update((x) => {
      x.levels = { '1': { stars: 3, bestTurns: 1 } };
      x.highestUnlocked = 2;
    });
    const code = other.app.exportCode();
    const { app, store } = setup({ ...seen, coins: 5 });
    expect(app.importCode(code)).toBeNull();
    expect(store.get().coins).toBe(15);
    expect(store.get().achievementsPaid).toEqual(['bb.ach.levels.1']);
  });
});

describe('M8 Shop › Coins in the app (RULE-META-07..09)', () => {
  const seen = {
    get onboarding() {
      return { home: true, game: true };
    },
  };

  it('IAP-02 the shop view lists the products with store prices, or says the store is unavailable', async () => {
    const { app, platform } = setup({ ...seen });
    await app.storeReady();
    expect(app.view().store).toEqual({
      available: true,
      supporter: false,
      products: [
        { id: 'coins.500', price: '$0.99' },
        { id: 'coins.1500', price: '$2.99' },
        { id: 'coins.3500', price: '$4.99' },
        { id: 'coins.8000', price: '$9.99' },
        { id: 'supporter', price: '$2.99' },
      ],
    });
    const off = setup({ ...seen });
    off.platform.store.ready = false;
    expect(platform.store.available()).toBe(true);
    const app2 = new AppController({
      platform: off.platform,
      store: off.store,
      dev: true,
      log: () => undefined,
    });
    app2.boot();
    await app2.storeReady();
    expect(app2.view().store).toEqual({ available: false, supporter: false, products: [] });
  });

  it('IAP-01 IAP-02 buying a pack adds its coins with a toast; a cancel changes nothing; pending says so', async () => {
    const { app, store, platform } = setup({ ...seen, coins: 0 });
    await app.storeReady();
    platform.store.nextResult = 'cancelled';
    await app.buyProduct('coins.1500');
    expect(store.get().coins).toBe(0);
    expect(app.view().toast).toBeNull();
    platform.store.nextResult = 'pending';
    await app.buyProduct('coins.1500');
    expect(app.view().toast).toBe('Waiting for approval');
    platform.store.nextResult = 'purchased';
    await app.buyProduct('coins.1500');
    expect(store.get().coins).toBe(1500);
    expect(platform.store.finished).toHaveLength(1);
  });

  it('IAP-03 IAP-04 Supporter shows as owned; Restore and Redeem code report back', async () => {
    const { app, store, platform } = setup({ ...seen, coins: 0 });
    await app.storeReady();
    await app.restorePurchases();
    expect(app.view().toast).toBe('Nothing to restore');
    platform.store.owned = ['supporter'];
    await app.restorePurchases();
    expect(app.view().toast).toBe('Purchases restored');
    expect(app.view().store.supporter).toBe(true);
    expect(store.get().coins).toBe(1000);
    await app.redeemCode();
    expect(platform.store.redeemed).toBe(1);
  });

  it('IAP-05 a refund in the app takes the coins back and says so', async () => {
    const { app, store, platform } = setup({ ...seen, coins: 0 });
    await app.storeReady();
    await app.buyProduct('coins.500');
    const tx = platform.store.finished[0] ?? '';
    platform.store.emitRevoke('coins.500', tx);
    await app.storeIdle();
    expect(store.get().coins).toBe(0);
    expect(app.view().toast).toBe('A refunded purchase was removed');
  });
});
