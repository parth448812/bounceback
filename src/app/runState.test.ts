// Run state across Pause › Back to menu, app kills and Resume (QA batch 2, Tech Spec §6.3 / §7.4).
import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../tests/support/fakes';
import { resolve } from '../../tests/support/index';
import { AIM_TABLE, restoreRun, stateHash, type Run, type RunSnapshot } from '../core/index';
import { levelById } from '../content/levels/index';
import { decodeSave, encodeSave } from '../meta/exportCode';
import { SaveStore, defaultSave, loadSave, validateSave, type SaveV6 } from '../meta/save';
import { createFakePlatform, type FakePlatform } from '../platform/fake';
import { AppController, FINALE_MS } from './app';

const fail = (): never => {
  throw new Error('missing');
};

function setup(save?: Partial<SaveV6>, again?: { platform: FakePlatform; clock: FakeClock }) {
  const clock = again?.clock ?? new FakeClock(Date.UTC(2026, 11, 10));
  const p = again?.platform ?? createFakePlatform({ clock, seed: 42 });
  const store = new SaveStore(p.storage, p.clock, {
    ...defaultSave(new Date(clock.now()).toISOString()),
    ...save,
  });
  const app = new AppController({ platform: p, store, dev: true, log: () => undefined });
  app.boot();
  return { app, platform: p, store, clock };
}

/** A relaunch: a new app on the same storage, as after the process was killed. */
async function relaunch(platform: FakePlatform, clock: FakeClock) {
  const loaded = await loadSave(platform.storage, clock);
  return setup(loaded.save, { platform, clock });
}

/** An unbreakable block on the kill row: the next shot loses (no Core to clear it). */
function rigLoss(app: AppController): void {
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
  // Keep the hand-built id below nextEntityId, as real runs do (SNP-06 range checks).
  s.run.state.nextEntityId = Math.max(s.run.state.nextEntityId, 1000);
}

function loseEndless(app: AppController, clock: FakeClock): void {
  rigLoss(app);
  const s = app.session ?? fail();
  s.input.handle({ t: 'AimStep', n: -160 });
  s.input.handle({ t: 'Fire' });
  resolve(s.run);
  s.endFrame();
  expect(s.run.state.phase).toBe('LOST');
  clock.advance(FINALE_MS.lost);
  expect(app.fsm.state).toBe('RESULTS');
}

/** Fire the current aim and let `ticks` ticks play (the shot is still in flight after them). */
function fireAndWatch(app: AppController, ticks: number): Run {
  const s = app.session ?? fail();
  s.input.handle({ t: 'AimStep', n: -40 });
  s.input.handle({ t: 'Fire' });
  for (let i = 0; i < ticks && s.run.state.phase === 'RESOLVING'; i++) s.step();
  s.endFrame();
  expect(s.run.state.phase).toBe('RESOLVING');
  return s.run;
}

/** Where `snap` ends after firing AIM_TABLE[aim] (and recalling at `recallTick`), played straight. */
function playedOut(snap: RunSnapshot, aim: number, recallTick: number | null = null): string {
  const r = restoreRun(snap, levelById);
  expect(r.fire(AIM_TABLE[aim] ?? fail()).ok).toBe(true);
  while (r.state.phase === 'RESOLVING') {
    if (r.state.turnTick === recallTick) expect(r.recall().ok).toBe(true);
    r.tick();
  }
  return stateHash(r);
}

describe('run state survives leaving and resuming (QA batch 2)', () => {
  it('FSM-07 Back to menu mid-shot, then Resume: the shot is not undone, the turn finishes as fired', () => {
    const { app, store } = setup();
    app.startEndless();
    const before = store.get().activeRun ?? fail();
    const aim = (app.session ?? fail()).aim.aimIndex;
    fireAndWatch(app, 120);
    app.pause();
    app.quit();
    expect(app.resumeRun()).toBe(true);
    const r = app.session?.run ?? fail();
    expect(r.state.phase).toBe('AIMING');
    expect(r.state.turn).toBe(2);
    expect(stateHash(r)).toBe(playedOut(before, aim - 40));
    expect(stateHash(r)).not.toBe(before.hash);
    // The finished turn is the saved run now, with no move pending.
    expect(store.get().activeRun?.hash).toBe(stateHash(r));
    expect(store.get().activeMove).toBeNull();
  });

  it('FSM-07 the fired move is written at once, so an app kill mid-shot also finishes the turn', async () => {
    const { app, store, platform, clock } = setup();
    app.startEndless();
    const before = store.get().activeRun ?? fail();
    const aim = (app.session ?? fail()).aim.aimIndex;
    fireAndWatch(app, 60);
    await store.idle(); // no background event: the process just dies
    const next = await relaunch(platform, clock);
    expect(next.store.get().activeMove).not.toBeNull();
    expect(next.app.resumeRun()).toBe(true);
    const r = next.app.session?.run ?? fail();
    expect(r.state.turn).toBe(2);
    expect(stateHash(r)).toBe(playedOut(before, aim - 40));
  });

  it('FSM-07 a recall is written at once and replayed at the same tick after an app kill', async () => {
    const { app, store, platform, clock } = setup();
    app.startEndless();
    const aim = (app.session ?? fail()).aim.aimIndex;
    const s = app.session ?? fail();
    s.run.state.ballCount = 40; // enough balls that some are still flying when Recall opens
    s.input.handle({ t: 'AimStep', n: -40 });
    s.input.handle({ t: 'Fire' });
    const before = store.get().activeRun ?? fail(); // the pre-Fire snapshot
    expect(before.ballCount).toBe(40);
    let recallTick = -1;
    for (let i = 0; i < 5000 && s.run.state.phase === 'RESOLVING'; i++) {
      s.step();
      if (s.run.state.turnTick >= 300) {
        recallTick = s.run.state.turnTick;
        expect(s.input.handle({ t: 'Recall' })).toBe(true);
        break;
      }
    }
    expect(recallTick).toBeGreaterThan(0);
    // The process dies before the frame ends (the new turn's snapshot is not written yet).
    await store.idle();
    const next = await relaunch(platform, clock);
    expect(next.store.get().activeMove?.recallTick).toBe(recallTick);
    expect(next.app.resumeRun()).toBe(true);
    expect(stateHash(next.app.session?.run ?? fail())).toBe(
      playedOut(before, aim - 40, recallTick),
    );
  });

  it('FSM-07 leaving a losing shot mid-flight does not dodge the loss', () => {
    const { app, store, clock } = setup();
    app.startEndless();
    rigLoss(app);
    const s = app.session ?? fail();
    s.input.handle({ t: 'AimStep', n: -160 });
    s.input.handle({ t: 'Fire' });
    for (let i = 0; i < 60 && s.run.state.phase === 'RESOLVING'; i++) s.step();
    s.endFrame();
    expect(s.run.state.phase).toBe('RESOLVING');
    app.pause();
    app.quit();
    expect(store.get().endless.runs).toBe(0);
    expect(app.resumeRun()).toBe(true);
    expect(app.session?.run.state.phase).toBe('LOST');
    expect(store.get().endless.runs).toBe(1);
    expect(store.get().activeRun).toBeNull();
    clock.advance(FINALE_MS.lost);
    expect(app.fsm.state).toBe('RESULTS');
  });

  it('FSM-07 the armed ability is part of the fired move (meter use is not refunded by leaving)', () => {
    const { app, store } = setup({ coins: 100 });
    app.startEndless();
    const s = app.session ?? fail();
    s.run.state.meter.charge = 1000;
    expect(s.input.handle({ t: 'Ability' })).toBe(true);
    fireAndWatch(app, 30);
    expect(store.get().activeRun?.pendingAbility).toBe('powerShot');
    app.pause();
    app.quit();
    expect(app.resumeRun()).toBe(true);
    const r = app.session?.run ?? fail();
    expect(r.state.turn).toBe(2);
    expect(r.state.meter.charge).toBeLessThan(1000);
  });

  it('FSM-08 Continue, Back to menu, Resume, lose again: still one run, only the coins since are paid', () => {
    const { app, store, clock } = setup({ coins: 100 });
    app.startEndless();
    (app.session ?? fail()).run.state.coinsThisRun = 80;
    loseEndless(app, clock);
    expect(store.get().coins).toBe(260);
    expect(store.get().endless.runs).toBe(1);
    expect(app.continueRun()).toBe(true);
    expect(store.get().coins).toBe(210);
    app.pause();
    app.quit();
    expect(app.resumeRun()).toBe(true);
    const r = app.session?.run ?? fail();
    loseEndless(app, clock);
    const earnedSince =
      Math.floor(r.state.turn / 5) - Math.floor(1 / 5) + 2 * (r.state.coinsThisRun - 80);
    expect(store.get().endless.runs).toBe(1);
    expect(store.get().coins).toBe(210 + earnedSince);
  });

  it('FSM-08 the recorded loss survives an app kill after a Continue', async () => {
    const { app, store, clock, platform } = setup({ coins: 100 });
    app.startEndless();
    (app.session ?? fail()).run.state.coinsThisRun = 80;
    loseEndless(app, clock);
    expect(app.continueRun()).toBe(true);
    await store.idle();
    const next = await relaunch(platform, clock);
    expect(next.store.get().activeRecorded).toEqual({ score: 1, collected: 80 });
    expect(next.app.resumeRun()).toBe(true);
    loseEndless(next.app, next.clock);
    expect(next.store.get().endless.runs).toBe(1);
    expect(next.store.get().coins).toBeLessThan(210 + 10);
  });

  it('FSM-09 a bought ability is written with its coins: Back to menu and Resume keep it armed', async () => {
    const { app, store, platform } = setup({ coins: 100 });
    app.startEndless();
    expect(app.buyAbility()).toBe(true);
    await store.idle();
    const disk = (await loadSave(platform.storage, platform.clock)).save;
    expect(disk.coins).toBe(85);
    expect(disk.activeRun?.pendingAbility).toBe('powerShot');
    expect(disk.activeRun?.abilityBuys).toBe(1);
    app.pause();
    app.quit();
    expect(app.resumeRun()).toBe(true);
    const run = app.session?.run ?? fail();
    expect(run.state.pendingAbility).toBe('powerShot');
    expect(run.state.abilityBuys).toBe(1);
    expect(store.get().coins).toBe(85);
  });

  it('FSM-09 a bought Shockwave stays used after Back to menu and Resume', () => {
    const { app, store } = setup({ coins: 100, abilitiesUnlocked: ['shockwave'] });
    app.updateSettings({ lastAbility: 'shockwave' });
    app.startEndless();
    expect(app.buyAbility()).toBe(true);
    const after = stateHash(app.session?.run ?? fail());
    app.pause();
    app.quit();
    expect(app.resumeRun()).toBe(true);
    expect(stateHash(app.session?.run ?? fail())).toBe(after);
    expect(store.get().coins).toBe(85);
  });

  it('FSM-10 a paid Continue is on disk with its new turn before the debounce runs', async () => {
    const { app, store, clock, platform } = setup({ coins: 120 });
    app.startEndless();
    loseEndless(app, clock);
    expect(app.continueRun()).toBe(true);
    await store.idle();
    const disk = (await loadSave(platform.storage, platform.clock)).save;
    expect(disk.coins).toBe(70);
    expect(disk.activeRun?.revives).toBe(1);
  });

  it('SAV-26 the fired move and the recorded loss stay on the device: export drops them, import keeps the device copy', () => {
    const { app, store, clock } = setup({ coins: 100 });
    app.startEndless();
    (app.session ?? fail()).run.state.coinsThisRun = 30;
    loseEndless(app, clock);
    expect(app.continueRun()).toBe(true);
    fireAndWatch(app, 30);
    const move = store.get().activeMove ?? fail();
    const recorded = store.get().activeRecorded ?? fail();
    const code = encodeSave(store.get());
    const decoded = decodeSave(code);
    if (!decoded.ok) throw new Error(decoded.error);
    expect(decoded.value.activeMove).toBeNull();
    expect(decoded.value.activeRecorded).toBeNull();
    expect(app.importCode(code)).toBeNull();
    expect(store.get().activeMove).toEqual(move);
    expect(store.get().activeRecorded).toEqual(recorded);
  });

  it('SAV-26 a save without the fields loads them as null; malformed ones, or ones without a run, are dropped', () => {
    const base = defaultSave('2026-12-10T00:00:00.000Z');
    const old: Partial<SaveV6> = { ...base };
    delete old.activeMove;
    delete old.activeRecorded;
    const a = validateSave(old);
    if (!a.ok) throw new Error(a.error);
    expect(a.value.activeMove).toBeNull();
    expect(a.value.activeRecorded).toBeNull();
    const { app, store } = setup();
    app.startEndless();
    const activeRun = store.get().activeRun ?? fail();
    const good = { placement: null, dir: { x: 0, y: -1 }, recallTick: null };
    const keep = validateSave({
      ...base,
      activeRun,
      activeMove: good,
      activeRecorded: { score: 4, collected: 2 },
    });
    if (!keep.ok) throw new Error(keep.error);
    expect(keep.value.activeMove).toEqual(good);
    expect(keep.value.activeRecorded).toEqual({ score: 4, collected: 2 });
    for (const bad of [
      { activeMove: { dir: { x: 'a', y: 1 }, placement: null, recallTick: null } },
      { activeMove: { dir: { x: 0, y: -1 }, placement: 7, recallTick: null } },
      { activeMove: { dir: { x: 0, y: -1 }, placement: null, recallTick: -3 } },
      { activeRecorded: { score: -1, collected: 0 } },
      { activeRecorded: 'x' },
    ]) {
      const r = validateSave({ ...base, activeRun, ...bad });
      if (!r.ok) throw new Error(r.error);
      expect(r.value.activeRun).not.toBeNull();
      if ('activeMove' in bad) expect(r.value.activeMove).toBeNull();
      else expect(r.value.activeRecorded).toBeNull();
    }
    const noRun = validateSave({
      ...base,
      activeRun: null,
      activeMove: good,
      activeRecorded: { score: 4, collected: 2 },
    });
    if (!noRun.ok) throw new Error(noRun.error);
    expect(noRun.value.activeMove).toBeNull();
    expect(noRun.value.activeRecorded).toBeNull();
  });

  it('UI-57 a saved run that cannot be restored says so and what to do next', () => {
    const { app, store } = setup();
    app.startEndless();
    app.pause();
    app.quit();
    store.update((s) => {
      const r = s.activeRun ?? fail();
      s.activeRun = { ...r, hash: 'not-the-hash' };
    });
    expect(app.resumeRun()).toBe(false);
    expect(app.view().toast).toBe("Your saved run couldn't be loaded. Tap the Core for a new run.");
    expect(store.get().activeRun).toBeNull();
  });
});
