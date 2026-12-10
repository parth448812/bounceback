// QA Track 2 probes (chaos and state). Each `it.fails` demonstrates a finding in
// /mnt/project-files/qa/findings/T2.md: it asserts the CORRECT behaviour, so it fails while the
// bug exists and `it.fails` keeps the suite green. When the bug is fixed the probe starts
// "passing", `it.fails` turns red, and the probe should become a normal regression test.
import { describe, expect, it } from 'vitest';
import { FakeClock } from '../support/fakes';
import { resolve } from '../support/index';
import { AppController, FINALE_MS } from '../../src/app/app';
import { Loop } from '../../src/app/loop';
import {
  BACKUP_KEY,
  SAVE_KEY,
  SaveStore,
  defaultSave,
  loadSave,
  type SaveV5,
} from '../../src/meta/save';
import { createFakePlatform, type FakePlatform } from '../../src/platform/fake';

function setup(save?: Partial<SaveV5>, platform?: FakePlatform) {
  const clock = new FakeClock(Date.UTC(2026, 11, 10));
  const p = platform ?? createFakePlatform({ clock, seed: 42 });
  const store = new SaveStore(p.storage, clock, {
    ...defaultSave(new Date(clock.now()).toISOString()),
    ...save,
  });
  const app = new AppController({ platform: p, store, dev: true, log: () => undefined });
  app.boot();
  return { app, platform: p, store, clock };
}

const fail = (): never => {
  throw new Error('missing');
};

/** Lose the current Endless turn: an unbreakable block on the danger row, then fire. */
function loseEndless(app: AppController, clock: FakeClock): void {
  const s = app.session ?? fail();
  const g = s.run.state.grid;
  for (let i = 0; i < g.length; i++) if (g[i]?.kind === 'core') g[i] = { kind: 'empty' };
  g[(s.run.state.offRows + 10) * 9 + 0] = {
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

describe('QA-T2 probes', () => {
  it.fails('QA-T2-01 a continued run that is quit and resumed is not counted or paid twice', () => {
    const { app, store, clock } = setup({ coins: 500 });
    app.startEndless();
    // Play a few turns so the run is worth some coins.
    for (let i = 0; i < 12; i++) {
      const s = app.session ?? fail();
      s.input.handle({ t: 'Fire' });
      resolve(s.run);
      s.endFrame();
      if (s.run.state.phase !== 'AIMING') break;
    }
    loseEndless(app, clock);
    const after1 = store.get().coins;
    const paid1 = app.view().results?.coins ?? fail();
    expect(store.get().endless.runs).toBe(1);
    expect(app.continueRun()).toBe(true);
    // Pause › Quit, then Home › Resume (or: the app is killed and relaunched).
    app.pause();
    app.quit();
    expect(app.resumeRun()).toBe(true);
    loseEndless(app, clock);
    const paid2 = app.view().results?.coins ?? fail();
    // Same run: still one run, and the second loss pays only what was earned since the continue.
    expect(store.get().endless.runs).toBe(1);
    expect(paid2).toBeLessThan(paid1);
    expect(store.get().coins).toBeLessThanOrEqual(after1 - 50 + 5);
  });

  it.fails('QA-T2-02 a bought ability survives Pause › Quit › Resume (coins are not lost)', () => {
    const { app, store } = setup({ coins: 100 });
    app.startEndless();
    expect(app.buyAbility()).toBe(true);
    expect(store.get().coins).toBe(85);
    app.pause();
    app.quit();
    expect(app.resumeRun()).toBe(true);
    const run = app.session?.run ?? fail();
    // Either the armed ability came back, or the 15 coins did.
    expect(run.state.pendingAbility !== null || store.get().coins === 100).toBe(true);
  });

  it.fails(
    'QA-T2-03 save timestamps are wall-clock dates (the app clock is performance.now)',
    async () => {
      // browserClock.now = performance.now(): milliseconds since page load, e.g. 12.3 s.
      const clock = new FakeClock(12_345);
      const p = createFakePlatform({ clock });
      const store = new SaveStore(
        p.storage,
        clock,
        defaultSave(new Date(clock.now()).toISOString()),
      );
      store.update((s) => {
        s.coins += 1;
      });
      await store.flush();
      const saved = JSON.parse(p.storage.data.get(SAVE_KEY) ?? '{}') as SaveV5;
      expect(saved.updatedAt.startsWith('1970')).toBe(false);
    },
  );

  it.fails('QA-T2-04 an unreadable primary save is not copied over the good backup', async () => {
    const clock = new FakeClock(Date.UTC(2026, 11, 10));
    const p = createFakePlatform({ clock });
    const good = defaultSave('2026-12-01T00:00:00.000Z');
    good.coins = 4321;
    p.storage.data.set(SAVE_KEY, '{"version":5,"coins":'); // torn write
    p.storage.data.set(BACKUP_KEY, JSON.stringify(good));
    const loaded = await loadSave(p.storage, clock);
    expect(loaded.recoveredFrom).toBe('backup');
    const store = new SaveStore(p.storage, clock, loaded.save);
    // Primary write fails after the backup copy (storage full, app killed mid-write).
    const set = p.storage.set.bind(p.storage);
    p.storage.set = (k: string, v: string) =>
      k === SAVE_KEY ? Promise.reject(new Error('disk full')) : set(k, v);
    store.update((s) => {
      s.coins += 1;
    });
    await store.flush();
    const again = await loadSave(p.storage, clock);
    expect(again.save.coins).toBeGreaterThanOrEqual(4321);
  });

  it.fails('QA-T2-05 a save from a newer build survives two writes by an older build', async () => {
    const clock = new FakeClock(Date.UTC(2026, 11, 10));
    const p = createFakePlatform({ clock });
    const newer = { ...defaultSave('2026-12-01T00:00:00.000Z'), version: 6, coins: 9999 };
    p.storage.data.set(SAVE_KEY, JSON.stringify(newer));
    const loaded = await loadSave(p.storage, clock);
    expect(loaded.recoveredFrom).toBe('defaults'); // older TestFlight build can't read v6
    const store = new SaveStore(p.storage, clock, loaded.save);
    // Two ordinary writes (e.g. toggle a setting, then finish the Home tour).
    store.update((s) => {
      s.settings.sound = true;
    });
    await store.flush();
    store.update((s) => {
      s.onboarding.home = true;
    });
    await store.flush();
    const kept = [p.storage.data.get(SAVE_KEY), p.storage.data.get(BACKUP_KEY)].some((r) =>
      r?.includes('"coins":9999'),
    );
    expect(kept).toBe(true);
  });

  it.fails('QA-T2-06 Reset progress from Pause ends the run in progress', () => {
    const { app, store, clock } = setup({ highestUnlocked: 30 });
    app.openLevels();
    app.playLevel(30);
    app.pause();
    app.openSettings();
    app.resetProgress();
    app.closeSettings();
    app.resume();
    // The level-30 run is still live on a fresh save; win it.
    const s = app.session ?? fail();
    expect(app.fsm.state).toBe('GAME');
    s.run.state.phase = 'WON';
    s.endFrame();
    clock.advance(FINALE_MS.won);
    const save = store.get();
    // A reset save must not hold a cleared level 30 above highestUnlocked 1, nor Pierce.
    expect(save.levels['30']).toBeUndefined();
    expect(save.abilitiesUnlocked).toEqual(['powerShot']);
  });

  it.fails('QA-T2-07 Restart keeps the difficulty of the run being restarted', () => {
    const { app } = setup();
    app.updateSettings({ difficulty: 'medium' });
    app.startEndless();
    app.pause();
    app.quit();
    // Back on Home the player flips the switch to Easy, then resumes the Medium run.
    app.updateSettings({ difficulty: 'easy' });
    expect(app.resumeRun()).toBe(true);
    app.pause();
    app.restart();
    const mode = app.session?.run.config.mode;
    expect(mode).toEqual({ kind: 'endless', difficulty: 'medium' });
  });

  it.fails('QA-T2-08 the game loop keeps running after one frame throws', () => {
    let frames = 0;
    const cbs: ((t: number) => void)[] = [];
    const loop = new Loop({
      raf: (cb) => {
        cbs.push(cb);
        return cbs.length;
      },
      caf: () => undefined,
      step: () => undefined,
      multiplier: () => 1,
      afterFrame: () => {
        frames++;
        if (frames === 2) throw new Error('renderer hiccup');
      },
    });
    loop.start();
    for (let t = 0; t < 5; t++) {
      const cb = cbs.shift();
      if (!cb) break;
      try {
        cb(t * 16);
      } catch {
        // the browser swallows it and reports it to window.onerror
      }
    }
    expect(frames).toBeGreaterThan(2);
  });

  it.fails('QA-T2-09 two quick taps on Watch an ad pay once', async () => {
    const { app, store, platform } = setup({ coins: 0 });
    platform.ads.ready = true;
    await Promise.all([app.watchAd(), app.watchAd()]);
    expect(platform.ads.shown).toBe(1);
    expect(store.get().coins).toBe(25);
  });

  it.fails('QA-T2-10 a storage read that fails once at launch does not wipe progress', async () => {
    const clock = new FakeClock(Date.UTC(2026, 11, 10));
    const p = createFakePlatform({ clock });
    const real = { ...defaultSave('2026-12-01T00:00:00.000Z'), coins: 4321, highestUnlocked: 80 };
    p.storage.data.set(SAVE_KEY, JSON.stringify(real));
    p.storage.failReads = true; // e.g. Preferences bridge not ready / I/O error at cold start
    const loaded = await loadSave(p.storage, clock);
    p.storage.failReads = false;
    const store = new SaveStore(p.storage, clock, loaded.save);
    // Two ordinary writes later (finish a tour, change a setting)...
    store.update((s) => {
      s.onboarding.home = true;
    });
    await store.flush();
    store.update((s) => {
      s.settings.sound = true;
    });
    await store.flush();
    const again = await loadSave(p.storage, clock);
    expect(again.save.coins).toBe(4321);
  });

  it.fails('QA-T2-11 a paid Continue survives a crash right after it', async () => {
    const { app, store, clock, platform } = setup({ coins: 120 });
    app.startEndless();
    loseEndless(app, clock);
    expect(app.continueRun()).toBe(true);
    await store.idle();
    // Process dies inside the 500 ms debounce (crash / jetsam, no background event).
    const loaded = await loadSave(platform.storage, clock);
    expect(loaded.save.coins).toBe(70);
    expect(loaded.save.activeRun).not.toBeNull();
  });
});
