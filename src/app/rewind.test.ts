// Rewind a turn (GDD RULE-TURN-08, Tech Spec §6.3 "Rewind"): RWD-02..06 and RWD-08.
import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../tests/support/fakes';
import { resolve } from '../../tests/support/index';
import { stateHash, type Placement, type Vec2 } from '../core/index';
import { decodeSave, encodeSave } from '../meta/exportCode';
import { SaveStore, defaultSave, loadSave, validateSave, type SaveV6 } from '../meta/save';
import { createFakePlatform, type FakePlatform } from '../platform/fake';
import { AppController, FINALE_MS } from './app';

const fail = (): never => {
  throw new Error('missing');
};

function setup(save?: Partial<SaveV6>, again?: { platform: FakePlatform; clock: FakeClock }) {
  const clock = again?.clock ?? new FakeClock(Date.UTC(2026, 11, 13));
  const p = again?.platform ?? createFakePlatform({ clock, seed: 42 });
  const store = new SaveStore(p.storage, p.clock, {
    ...defaultSave(new Date(clock.now()).toISOString()),
    ...save,
  });
  const app = new AppController({ platform: p, store, dev: true, log: () => undefined });
  app.boot();
  return { app, platform: p, store, clock };
}

const session = (app: AppController) => app.session ?? fail();

/** Put the active piece on row 6, column 4 (a mirror leans '/'); returns the placement. */
function place(app: AppController): Placement {
  const run = session(app).run;
  const type = run.pieceQueue()[0] ?? fail();
  const at = { row: 6, col: 4 };
  const p: Placement =
    type === 'mirror'
      ? { type, at, dir: '/' }
      : type === 'portal'
        ? { type, entry: at, exit: { row: 6, col: 1 } }
        : { type, at };
  expect(run.setPlacement(p).ok).toBe(true);
  return p;
}

/** Fire `n` steps off straight up and play the turn out; returns the direction fired. */
function shoot(app: AppController, n = -40): Vec2 {
  const s = session(app);
  s.input.handle({ t: 'AimStep', n });
  const dir = s.aim.current() ?? fail();
  const fired = { x: dir.x, y: dir.y };
  s.input.handle({ t: 'Fire' });
  resolve(s.run);
  s.endFrame();
  return fired;
}

/** An unbreakable block on the kill row: the next shot loses. */
function rigLoss(app: AppController): void {
  const s = session(app);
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
  s.run.state.nextEntityId = Math.max(s.run.state.nextEntityId, 1000);
}

function lose(app: AppController, clock: FakeClock): void {
  rigLoss(app);
  shoot(app, -160);
  expect(session(app).run.state.phase).toBe('LOST');
  clock.advance(FINALE_MS.lost);
  expect(app.fsm.state).toBe('RESULTS');
}

describe('rewind a turn (RULE-TURN-08)', () => {
  it('RWD-02 no offer on the first turn, mid-shot, with an ability armed, after a rewind or a Continue, or after five', () => {
    const { app, clock } = setup({ coins: 2000 });
    app.startEndless();
    expect(app.rewindOffer()).toBeNull();
    expect(app.rewind()).toBe(false);
    const s = session(app);
    s.input.handle({ t: 'AimStep', n: -40 });
    s.input.handle({ t: 'Fire' });
    for (let i = 0; i < 30; i++) s.step();
    s.endFrame();
    expect(s.run.state.phase).toBe('RESOLVING');
    expect(app.rewindOffer()).toBeNull();
    resolve(s.run);
    s.endFrame();
    expect(app.rewindOffer()).toEqual({ price: 20, turn: 1 });
    // An armed ability (here bought) hides it for this turn.
    expect(app.buyAbility()).toBe(true);
    expect(app.rewindOffer()).toBeNull();
    shoot(app);
    for (const price of [20, 30, 40, 50, 60]) {
      expect(app.rewindOffer()?.price).toBe(price);
      expect(app.rewind()).toBe(true);
      expect(app.rewindOffer()).toBeNull();
      shoot(app);
    }
    expect(app.rewindOffer()).toBeNull();
    // After a Continue: nothing to rewind until the next shot (a fresh run to keep the cap apart).
    app.pause();
    app.quit();
    app.startEndless();
    lose(app, clock);
    expect(app.continueRun()).toBe(true);
    expect(app.rewindOffer()).toBeNull();
  });

  it('RWD-02 too few coins: rewind() refuses and changes nothing', () => {
    const { app, store } = setup({ coins: 19 });
    app.startEndless();
    shoot(app);
    const before = stateHash(session(app).run);
    expect(app.rewindOffer()).toEqual({ price: 20, turn: 1 });
    expect(app.rewind()).toBe(false);
    expect(store.get().coins).toBe(19);
    expect(stateHash(session(app).run)).toBe(before);
  });

  it('RWD-03 rewind restores the pre-Fire state, the piece and the aim, and costs 20 then 30', () => {
    const { app, store } = setup({ coins: 100 });
    app.startEndless();
    const placed = place(app);
    const s = session(app);
    s.run.state.coinsThisRun = 0;
    const dir = shoot(app);
    const pre = store.get().activeRewind?.point?.snap ?? fail();
    expect(pre.turn).toBe(1);
    expect(session(app).run.state.turn).toBe(2);
    expect(app.rewind()).toBe(true);
    expect(store.get().coins).toBe(80);
    const run = session(app).run;
    expect(run.state.phase).toBe('AIMING');
    expect(run.state.turn).toBe(1);
    expect(run.state.ballCount).toBe(pre.ballCount);
    expect(run.state.meter.charge).toBe(pre.meter);
    expect(run.state.coinsThisRun).toBe(pre.coinsThisRun);
    expect(store.get().activeRun?.hash).toBe(pre.hash);
    expect(run.state.pieces.tentative).toEqual(placed);
    const aim = session(app).aim.current() ?? fail();
    expect(aim.x).toBeCloseTo(dir.x, 12);
    expect(aim.y).toBeCloseTo(dir.y, 12);
    expect(session(app).lastShot).toEqual(dir);
    expect(app.rewindOffer()).toBeNull();
    shoot(app, 0);
    expect(app.rewindOffer()).toEqual({ price: 30, turn: 1 });
  });

  it('RWD-04 the same future: firing the same move again after a rewind ends in the same state', () => {
    const { app } = setup({ coins: 100 });
    app.startEndless();
    place(app);
    shoot(app);
    const first = stateHash(session(app).run);
    expect(app.rewind()).toBe(true);
    const s = session(app);
    s.input.handle({ t: 'Fire' });
    resolve(s.run);
    s.endFrame();
    expect(s.run.state.turn).toBe(2);
    expect(stateHash(s.run)).toBe(first);
  });

  it('RWD-05 Run over offers it; rewinding goes back to the lost turn and a later loss is still one run', () => {
    const { app, store, clock } = setup({ coins: 100 });
    app.startEndless();
    session(app).run.state.coinsThisRun = 10;
    lose(app, clock);
    expect(store.get().endless.runs).toBe(1);
    const paid = store.get().coins;
    expect(app.view().rewindOffer).toEqual({ price: 20, turn: 1 });
    expect(app.rewind()).toBe(true);
    expect(app.fsm.state).toBe('GAME');
    expect(app.view().results).toBeNull();
    const run = session(app).run;
    expect(run.state.phase).toBe('AIMING');
    expect(run.state.turn).toBe(1);
    expect(store.get().coins).toBe(paid - 20);
    expect(store.get().activeRecorded).not.toBeNull();
    lose(app, clock);
    expect(store.get().endless.runs).toBe(1);
    // Nothing new was earned since the first loss.
    expect(store.get().coins).toBe(paid - 20);
  });

  it('RWD-05 a level loss offers it too and goes back to the lost turn', () => {
    const { app, clock } = setup({ coins: 100 });
    app.startLevel(1);
    lose(app, clock);
    expect(app.view().levelResults?.won).toBe(false);
    expect(app.view().rewindOffer).toEqual({ price: 20, turn: 1 });
    expect(app.rewind()).toBe(true);
    expect(app.fsm.state).toBe('GAME');
    expect(app.view().levelResults).toBeNull();
    expect(session(app).run.state.phase).toBe('AIMING');
    expect(session(app).run.state.turn).toBe(1);
  });

  it('RWD-06 Fire writes the point; a rewind is on disk with its spend; Resume keeps the count and the offer', async () => {
    const { app, store, platform, clock } = setup({ coins: 100 });
    app.startEndless();
    shoot(app);
    expect(store.get().activeRewind?.used).toBe(0);
    expect(store.get().activeRewind?.point?.snap.turn).toBe(1);
    expect(app.rewind()).toBe(true);
    await store.idle();
    const disk = (await loadSave(platform.storage, platform.clock)).save;
    expect(disk.coins).toBe(80);
    expect(disk.activeRewind).toEqual({ used: 1, point: null });
    expect(disk.activeRun?.turn).toBe(1);
    shoot(app);
    app.pause();
    app.quit();
    await store.idle();
    const loaded = await loadSave(platform.storage, clock);
    const next = setup(loaded.save, { platform, clock });
    expect(next.app.resumeRun()).toBe(true);
    expect(next.app.rewindOffer()).toEqual({ price: 30, turn: 1 });
    expect(next.app.rewind()).toBe(true);
    expect(next.store.get().coins).toBe(50);
  });

  it('RWD-06 export leaves activeRewind out, import keeps the device copy, malformed ones load as null', () => {
    const { app, store } = setup({ coins: 100 });
    app.startEndless();
    shoot(app);
    const rw = store.get().activeRewind ?? fail();
    const code = encodeSave(store.get());
    const decoded = decodeSave(code);
    if (!decoded.ok) throw new Error(decoded.error);
    expect(decoded.value.activeRewind).toBeNull();
    expect(app.importCode(code)).toBeNull();
    expect(store.get().activeRewind).toEqual(rw);

    const base = defaultSave('2026-12-13T00:00:00.000Z');
    const old: Partial<SaveV6> = { ...base };
    delete old.activeRewind;
    const a = validateSave(old);
    if (!a.ok) throw new Error(a.error);
    expect(a.value.activeRewind).toBeNull();
    const activeRun = store.get().activeRun ?? fail();
    const keep = validateSave({ ...base, activeRun, activeRewind: rw });
    if (!keep.ok) throw new Error(keep.error);
    expect(keep.value.activeRewind).toEqual(rw);
    const badPoint = validateSave({
      ...base,
      activeRun,
      activeRewind: { used: 2, point: { snap: 7, move: null } },
    });
    if (!badPoint.ok) throw new Error(badPoint.error);
    expect(badPoint.value.activeRewind).toEqual({ used: 2, point: null });
    for (const bad of [{ used: -1, point: null }, { used: 'x', point: null }, 'x', { used: 9 }]) {
      const r = validateSave({ ...base, activeRun, activeRewind: bad });
      if (!r.ok) throw new Error(r.error);
      expect(r.value.activeRewind).toBeNull();
    }
    const noRun = validateSave({ ...base, activeRun: null, activeRewind: rw });
    if (!noRun.ok) throw new Error(noRun.error);
    expect(noRun.value.activeRewind).toBeNull();
  });

  it('RWD-08 the last shot is kept for the ghost path until the next Fire', () => {
    const { app } = setup({ coins: 100 });
    app.startEndless();
    expect(session(app).lastShot).toBeNull();
    const dir = shoot(app);
    expect(session(app).lastShot).toBeNull();
    expect(app.rewind()).toBe(true);
    expect(session(app).lastShot).toEqual(dir);
    expect(app.lastShotPreview()).not.toBeNull();
    shoot(app, 0);
    expect(session(app).lastShot).toBeNull();
    expect(app.lastShotPreview()).toBeNull();
  });
});
