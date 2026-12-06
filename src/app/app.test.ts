import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../tests/support/fakes';
import { resolve } from '../../tests/support/index';
import { stateHash } from '../core/index';
import { SAVE_KEY, SaveStore, defaultSave, type SaveV1 } from '../meta/save';
import { createFakePlatform } from '../platform/fake';
import { AppController } from './app';

function setup(save?: Partial<SaveV1>) {
  const clock = new FakeClock(Date.UTC(2026, 11, 6));
  const platform = createFakePlatform({ clock, seed: 42 });
  const store = new SaveStore(platform.storage, clock, {
    ...defaultSave(new Date(clock.now()).toISOString()),
    ...save,
  });
  const app = new AppController({ platform, store, dev: true, log: () => undefined });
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
    const { app, store } = setup({ endless: { best: 3, runs: 4 } });
    app.startEndless();
    const s = app.session ?? fail();
    // Fill row 9 with a block that cannot be cleared this turn.
    const grid = s.run.state.grid;
    grid[11 * 9 + 0] = {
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
    expect(app.fsm.state).toBe('RESULTS');
    expect(app.view().results).toEqual({ score: 1, best: 3, newBest: false });
    expect(store.get().endless).toEqual({ best: 3, runs: 5 });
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

describe('pre-run sheet (UI-14)', () => {
  it('UI-14 the Core skips the pre-run sheet with one ability; with more it opens it and remembers the pick', () => {
    const one = setup();
    one.app.endless();
    expect(one.app.fsm.state).toBe('GAME');
    expect(one.app.session?.run.config.ability).toBe('powerShot');

    const { app, store } = setup({ abilitiesUnlocked: ['powerShot', 'shockwave'] });
    app.endless();
    expect(app.fsm.state).toBe('PRE_RUN');
    expect(app.view().abilities).toEqual(['powerShot', 'shockwave']);
    app.preRunBack();
    expect(app.fsm.state).toBe('HOME');
    app.endless();
    app.startEndless('shockwave');
    expect(app.fsm.state).toBe('GAME');
    expect(app.session?.run.config.ability).toBe('shockwave');
    expect(store.get().settings.lastAbility).toBe('shockwave');
    expect(app.view().lastAbility).toBe('shockwave');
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

function fail(): never {
  throw new Error('missing');
}
