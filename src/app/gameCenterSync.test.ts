// GC-04: Game Center wiring in the app (GDD §13 RULE-META-12..16, Tech Spec §7.6, ADR 0012).
import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../tests/support/fakes';
import { resolve } from '../../tests/support/index';
import { gcSync } from '../meta/gameCenter';
import { SAVE_KEY, SaveStore, defaultSave, type SaveV6 } from '../meta/save';
import { createFakePlatform } from '../platform/fake';
import { AppController, FINALE_MS } from './app';

const seen = { onboarding: { home: true, game: true } };

function setup(save?: Partial<SaveV6>, o: { boot?: boolean } = {}) {
  const clock = new FakeClock(Date.UTC(2026, 11, 6));
  const platform = createFakePlatform({ clock, seed: 42 });
  const store = new SaveStore(platform.storage, clock, {
    ...defaultSave(new Date(clock.now()).toISOString()),
    ...seen,
    ...save,
  });
  const app = new AppController({
    platform,
    store,
    dev: true,
    log: () => undefined,
    today: () => '2026-12-06',
  });
  if (o.boot !== false) app.boot();
  return { app, platform, store, clock };
}

/** Let the port's promises settle. */
const settle = () => new Promise<void>((r) => setTimeout(r, 0));

function loseEndless(app: AppController, clock: FakeClock, turn = 5): void {
  app.startEndless();
  const s = app.session;
  if (!s) throw new Error('no session');
  s.run.state.turn = turn;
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
}

function winLevel1(app: AppController, clock: FakeClock): void {
  app.openLevels();
  app.playLevel(1);
  const s = app.session;
  if (!s) throw new Error('no session');
  s.input.handle({ t: 'Fire' });
  resolve(s.run);
  s.endFrame();
  clock.advance(FINALE_MS.won);
}

describe('GC-04 Game Center in the app (RULE-META-12, RULE-META-13)', () => {
  it('GC-04 signIn() runs once after Home first renders, never before or during BOOT', async () => {
    const { app, platform } = setup(undefined, { boot: false });
    void app.startGameCenter(); // still BOOT: ignored
    expect(platform.gameCenter.signIns).toBe(0);
    app.boot();
    expect(app.fsm.state).toBe('HOME');
    expect(platform.gameCenter.signIns).toBe(0); // boot alone never asks
    await app.startGameCenter();
    await app.startGameCenter();
    expect(platform.gameCenter.signIns).toBe(1);
  });

  it('GC-04 a signed-in player gets one submit + report of gcSync(save), the 50-coin bonus and its toast, flushed', async () => {
    const { app, platform, store } = setup({ coins: 100 });
    expect(app.view().gameCenter).toEqual({ available: true, alias: null });
    await app.startGameCenter();
    await settle();
    expect(app.view().gameCenter).toEqual({ available: true, alias: 'Tester' });
    // signIn's answer and the player event both arrive: still one sync.
    expect(platform.gameCenter.submitted).toHaveLength(1);
    expect(platform.gameCenter.reported).toHaveLength(1);
    const sync = gcSync(store.get());
    expect(platform.gameCenter.submitted[0]).toEqual(sync.scores);
    expect(platform.gameCenter.reported[0]).toEqual(sync.progress);
    expect(store.get().coins).toBe(150);
    expect(store.get().gameCenter.signInBonus).toBe(true);
    expect(app.view().toast).toBe('Game Center connected · +50 coins');
    await store.idle();
    const saved = JSON.parse(platform.storage.data.get(SAVE_KEY) ?? '{}') as SaveV6;
    expect(saved.coins).toBe(150);
  });

  it('GC-04 a later sign-in (already paid) syncs without a bonus or toast', async () => {
    const { app, platform, store } = setup({
      coins: 7,
      gameCenter: { easy: 0, medium: 0, hard: 0, signInBonus: true },
    });
    await app.startGameCenter();
    await settle();
    expect(store.get().coins).toBe(7);
    expect(app.view().toast).toBeNull();
    expect(platform.gameCenter.submitted).toHaveLength(1);
  });

  it('GC-04 an Endless run recorded and a level win each send submit + report again', async () => {
    const { app, platform, store, clock } = setup();
    await app.startGameCenter();
    await settle();
    loseEndless(app, clock, 12);
    await settle();
    expect(platform.gameCenter.submitted).toHaveLength(2);
    expect(platform.gameCenter.submitted[1]).toEqual(gcSync(store.get()).scores);
    expect(platform.gameCenter.submitted[1]?.[0]).toEqual({
      board: 'bb.endless.easy',
      value: store.get().gameCenter.easy,
    });
    expect(store.get().gameCenter.easy).toBeGreaterThanOrEqual(12);
    app.home();
    winLevel1(app, clock);
    await settle();
    expect(platform.gameCenter.submitted).toHaveLength(3);
    expect(platform.gameCenter.reported).toHaveLength(3);
    expect(platform.gameCenter.reported[2]).toEqual(gcSync(store.get()).progress);
  });

  it('GC-04 nothing is sent while signed out (declined, or signed out later)', async () => {
    const { app, platform, clock } = setup();
    platform.gameCenter.player = null;
    await app.startGameCenter();
    await settle();
    expect(app.view().gameCenter).toEqual({ available: true, alias: null });
    loseEndless(app, clock);
    await settle();
    expect(platform.gameCenter.submitted).toHaveLength(0);
    expect(platform.gameCenter.reported).toHaveLength(0);
    // Signs in later from the Settings app: synced then; signing out stops it again.
    platform.gameCenter.setPlayer({ alias: 'Later' });
    await settle();
    expect(app.view().gameCenter.alias).toBe('Later');
    expect(platform.gameCenter.submitted).toHaveLength(1);
    platform.gameCenter.setPlayer(null);
    await settle();
    expect(app.view().gameCenter.alias).toBeNull();
    app.home();
    winLevel1(app, clock);
    await settle();
    expect(platform.gameCenter.submitted).toHaveLength(1);
  });

  it('GC-04 without Game Center (available() false) nothing is asked, sent or shown', async () => {
    const { app, platform, clock } = setup(undefined, { boot: false });
    platform.gameCenter.ready = false;
    app.boot();
    await app.startGameCenter();
    loseEndless(app, clock);
    await settle();
    expect(platform.gameCenter.signIns).toBe(0);
    expect(platform.gameCenter.submitted).toHaveLength(0);
    expect(app.view().gameCenter).toEqual({ available: false, alias: null });
    app.showGameCenter('leaderboards');
    expect(platform.gameCenter.shown).toEqual([]);
  });

  it('GC-04 a rejected call never reaches the UI', async () => {
    const { app, platform, clock } = setup();
    const gc = platform.gameCenter;
    gc.submit = () => Promise.reject(new Error('offline'));
    gc.report = () => Promise.reject(new Error('offline'));
    await app.startGameCenter();
    loseEndless(app, clock);
    await settle();
    expect(app.view().toast).not.toMatch(/offline|error/i);
    const other = setup(undefined, { boot: false });
    other.platform.gameCenter.signIn = () => Promise.reject(new Error('restricted'));
    other.app.boot();
    await expect(other.app.startGameCenter()).resolves.toBeUndefined();
    expect(other.app.view().gameCenter).toEqual({ available: true, alias: null });
    expect(other.app.view().toast).toBeNull();
  });

  it('GC-04 showGameCenter opens Apple’s view only while signed in', async () => {
    const { app, platform } = setup();
    app.showGameCenter('leaderboards');
    expect(platform.gameCenter.shown).toEqual([]);
    await app.startGameCenter();
    app.showGameCenter('leaderboards');
    app.showGameCenter('achievements');
    expect(platform.gameCenter.shown).toEqual(['leaderboards', 'achievements']);
  });
});
