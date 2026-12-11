import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVEL_COUNT } from '../content/levels/index';
import { createRun } from '../core/index';
import { FakeClock } from '../../tests/support/fakes';
import { FakeStorage } from '../platform/fake';
import { SAVE_VERSION } from './migrations';
import {
  BACKUP_KEY,
  MAX_SAVE_COUNT,
  QUARANTINE_KEY,
  SAVE_KEY,
  SaveStore,
  defaultSave,
  STARTING_COINS,
  loadSave,
  parseSave,
  resetProgress,
  type SaveV6,
} from './save';

const NOW = Date.UTC(2026, 11, 6, 12, 0, 0);

function valid(patch: Partial<SaveV6> = {}): SaveV6 {
  return { ...defaultSave(new Date(NOW).toISOString()), ...patch };
}

describe('save basics (Tech Spec §6.3)', () => {
  it('SAV-01 empty storage loads defaults', async () => {
    const storage = new FakeStorage();
    const r = await loadSave(storage, new FakeClock(NOW));
    expect(r.recoveredFrom).toBe('defaults');
    expect(r.corrupt).toBe(false);
    expect(r.save.version).toBe(SAVE_VERSION);
    expect(r.save.coins).toBe(STARTING_COINS);
    expect(r.save.endless).toEqual({
      best: 0,
      runs: 0,
      bestMedium: 0,
      runsMedium: 0,
      bestHard: 0,
      runsHard: 0,
    });
    expect(r.save.settings.sound).toBe(false);
    expect(r.save.settings.haptics).toBe(true);
    expect(r.save.settings.aimGuide).toBe('short');
    expect(r.save.activeRun).toBeNull();
    expect(r.save.highestUnlocked).toBe(1);
  });

  it('SAV-10 theme defaults to Midnight and unknown stored themes load as Midnight', async () => {
    expect(valid().settings.theme).toBe('midnight');
    for (const legacy of ['system', 'dark', 'bogus']) {
      const storage = new FakeStorage();
      const stored = valid({ coins: 7 }) as unknown as { settings: Record<string, unknown> };
      stored.settings['theme'] = legacy;
      await storage.set(SAVE_KEY, JSON.stringify(stored));
      const r = await loadSave(storage, new FakeClock(NOW));
      expect(r.recoveredFrom, legacy).toBe('primary');
      expect(r.save.settings.theme).toBe('midnight');
      expect(r.save.coins).toBe(7);
    }
  });

  it('SAV-02 save/load round-trip', async () => {
    const storage = new FakeStorage();
    const clock = new FakeClock(NOW);
    const store = new SaveStore(storage, clock, valid());
    const snap = createRun({ mode: { kind: 'endless' }, seed: 9, ability: 'powerShot' }).snapshot();
    store.update((s) => {
      s.coins = 42;
      s.endless.best = 17;
      s.settings.aimGuide = 'long';
      s.activeRun = snap;
    });
    await store.flush();
    const r = await loadSave(storage, clock);
    expect(r.recoveredFrom).toBe('primary');
    expect(r.save).toEqual(store.get());
    expect(r.save.activeRun).toEqual(snap);
  });

  it('SAV-03 corrupt primary falls back to the backup', async () => {
    const storage = new FakeStorage();
    storage.data.set(SAVE_KEY, '{not json');
    storage.data.set(BACKUP_KEY, JSON.stringify(valid({ coins: 7 })));
    const r = await loadSave(storage, new FakeClock(NOW));
    expect(r.recoveredFrom).toBe('backup');
    expect(r.corrupt).toBe(true);
    expect(r.save.coins).toBe(7);
  });

  it('SAV-03 a primary that fails the schema also falls back', async () => {
    const storage = new FakeStorage();
    storage.data.set(SAVE_KEY, JSON.stringify({ version: 1, coins: 'lots' }));
    storage.data.set(BACKUP_KEY, JSON.stringify(valid({ coins: 3 })));
    const r = await loadSave(storage, new FakeClock(NOW));
    expect(r.recoveredFrom).toBe('backup');
    expect(r.save.coins).toBe(3);
  });

  it('SAV-04 both corrupt gives defaults without throwing', async () => {
    const storage = new FakeStorage();
    storage.data.set(SAVE_KEY, 'garbage');
    storage.data.set(BACKUP_KEY, '[]');
    const r = await loadSave(storage, new FakeClock(NOW));
    expect(r.recoveredFrom).toBe('defaults');
    expect(r.corrupt).toBe(true);
    expect(r.save.coins).toBe(STARTING_COINS);
  });

  it('SAV-04 a storage that throws gives defaults', async () => {
    const storage = new FakeStorage();
    storage.failReads = true;
    const r = await loadSave(storage, new FakeClock(NOW));
    expect(r.recoveredFrom).toBe('defaults');
  });

  it('SAV-06 the previous primary is copied to .bak before writing', async () => {
    const storage = new FakeStorage();
    const clock = new FakeClock(NOW);
    const first = JSON.stringify(valid({ coins: 1 }));
    storage.data.set(SAVE_KEY, first);
    const store = new SaveStore(storage, clock, valid({ coins: 1 }));
    store.update((s) => {
      s.coins = 2;
    });
    await store.flush();
    expect(storage.data.get(BACKUP_KEY)).toBe(first);
    const primary = JSON.parse(storage.data.get(SAVE_KEY) ?? 'null') as SaveV6;
    expect(primary.coins).toBe(2);
    const order = storage.log.filter((l) => l.op === 'set').map((l) => l.key);
    expect(order).toEqual([BACKUP_KEY, SAVE_KEY]);
  });

  it('SAV-08 ten changes in 100 ms make one write after the 500 ms debounce', async () => {
    const storage = new FakeStorage();
    const clock = new FakeClock(NOW);
    const store = new SaveStore(storage, clock, valid());
    for (let i = 0; i < 10; i++) {
      store.update((s) => {
        s.coins = i;
      });
      clock.advance(10);
    }
    expect(storage.writesTo(SAVE_KEY)).toBe(0);
    clock.advance(489); // last change at +90 ms → write due at +590 ms

    await store.idle();
    expect(storage.writesTo(SAVE_KEY)).toBe(0);
    clock.advance(1);
    await store.idle();
    expect(storage.writesTo(SAVE_KEY)).toBe(1);
    expect((JSON.parse(storage.data.get(SAVE_KEY) ?? 'null') as SaveV6).coins).toBe(9);
  });

  it('SAV-08 flush (background) writes immediately and cancels the pending write', async () => {
    const storage = new FakeStorage();
    const clock = new FakeClock(NOW);
    const store = new SaveStore(storage, clock, valid());
    store.update((s) => {
      s.coins = 5;
    });
    await store.flush();
    expect(storage.writesTo(SAVE_KEY)).toBe(1);
    clock.advance(1000);
    await store.idle();
    expect(storage.writesTo(SAVE_KEY)).toBe(1);
    await store.flush(); // nothing pending → no write
    expect(storage.writesTo(SAVE_KEY)).toBe(1);
  });

  it('SAV-09 an activeRun with an unsupported snapshot v is dropped; the rest loads', async () => {
    const storage = new FakeStorage();
    const snap = createRun({ mode: { kind: 'endless' }, seed: 3, ability: 'powerShot' }).snapshot();
    const raw = { ...valid({ coins: 11 }), activeRun: { ...snap, v: 1 } };
    storage.data.set(SAVE_KEY, JSON.stringify(raw));
    const r = await loadSave(storage, new FakeClock(NOW));
    expect(r.recoveredFrom).toBe('primary');
    expect(r.save.coins).toBe(11);
    expect(r.save.activeRun).toBeNull();
  });
});

describe('cosmetics on load, reset, replace (Tech Spec §6.3)', () => {
  const load = (x: unknown) => parseSave(JSON.stringify(x));

  it('SAV-15 Endless defaults to Easy; an unknown difficulty loads as Easy; a missing bestHard loads as 0', () => {
    const d = valid();
    expect(d.settings.difficulty).toBe('easy');
    const odd = JSON.parse(JSON.stringify(valid())) as Record<string, Record<string, unknown>>;
    (odd['settings'] as Record<string, unknown>)['difficulty'] = 'nightmare';
    expect(parseSave(JSON.stringify(odd))?.settings.difficulty).toBe('easy');
    const noBest = JSON.parse(JSON.stringify(valid())) as Record<string, Record<string, unknown>>;
    delete (noBest['endless'] as Record<string, unknown>)['bestHard'];
    expect(parseSave(JSON.stringify(noBest))?.endless.bestHard).toBe(0);
  });

  it('SAV-16 v5: each difficulty keeps its own best and run count; a missing runsHard loads as 0', () => {
    const d = valid();
    expect(d.version).toBe(SAVE_VERSION);
    expect(d.endless).toEqual({
      best: 0,
      runs: 0,
      bestMedium: 0,
      runsMedium: 0,
      bestHard: 0,
      runsHard: 0,
    });
    const noRuns = JSON.parse(JSON.stringify(valid())) as Record<string, Record<string, unknown>>;
    delete (noRuns['endless'] as Record<string, unknown>)['runsHard'];
    expect(parseSave(JSON.stringify(noRuns))?.endless.runsHard).toBe(0);
  });

  it('SAV-17 audio settings: fresh off with volumes 8/6; missing fields fill in (music follows sound); volumes clamp; still v5', () => {
    const d = valid();
    expect(d.settings).toMatchObject({ sound: false, music: false, sfxVolume: 8, musicVolume: 6 });
    const old = JSON.parse(JSON.stringify(valid())) as { settings: Record<string, unknown> };
    old.settings['sound'] = true;
    delete old.settings['music'];
    delete old.settings['sfxVolume'];
    delete old.settings['musicVolume'];
    const loaded = parseSave(JSON.stringify(old));
    expect(loaded?.version).toBe(SAVE_VERSION);
    expect(loaded?.settings).toMatchObject({
      sound: true,
      music: true,
      sfxVolume: 8,
      musicVolume: 6,
    });
    old.settings['sound'] = false;
    expect(parseSave(JSON.stringify(old))?.settings.music).toBe(false);
    old.settings['music'] = 'yes';
    old.settings['sfxVolume'] = 14.6;
    old.settings['musicVolume'] = 'loud';
    expect(parseSave(JSON.stringify(old))?.settings).toMatchObject({
      music: false,
      sfxVolume: 10,
      musicVolume: 6,
    });
    old.settings['sfxVolume'] = -3;
    old.settings['musicVolume'] = 4.4;
    expect(parseSave(JSON.stringify(old))?.settings).toMatchObject({
      sfxVolume: 0,
      musicVolume: 4,
    });
  });

  it('SAV-18 menu track: fresh Orbit; missing or unknown loads as Orbit', () => {
    expect(valid().settings.menuTrack).toBe('orbit');
    const old = JSON.parse(JSON.stringify(valid())) as { settings: Record<string, unknown> };
    delete old.settings['menuTrack'];
    expect(parseSave(JSON.stringify(old))?.settings.menuTrack).toBe('orbit');
    old.settings['menuTrack'] = 'kazoo';
    expect(parseSave(JSON.stringify(old))?.settings.menuTrack).toBe('orbit');
    old.settings['menuTrack'] = 'bayou';
    const s = parseSave(JSON.stringify(old));
    expect(s?.settings.menuTrack).toBe('bayou');
    expect(s?.version).toBe(SAVE_VERSION);
  });

  it('SAV-27 text size: fresh Standard; missing or unknown loads as Standard, no version bump', () => {
    expect(valid().settings.textSize).toBe('standard');
    const old = JSON.parse(JSON.stringify(valid())) as { settings: Record<string, unknown> };
    delete old.settings['textSize'];
    expect(parseSave(JSON.stringify(old))?.settings.textSize).toBe('standard');
    old.settings['textSize'] = 'huge';
    expect(parseSave(JSON.stringify(old))?.settings.textSize).toBe('standard');
    old.settings['textSize'] = 'larger';
    const s = parseSave(JSON.stringify(old));
    expect(s?.settings.textSize).toBe('larger');
    expect(s?.version).toBe(SAVE_VERSION);
  });

  it('SAV-28 Home orbits look: fresh Classic; missing or unknown loads as Classic; My ball round-trips', () => {
    expect(valid().settings.homeOrbit).toBe('classic');
    const old = JSON.parse(JSON.stringify(valid())) as { settings: Record<string, unknown> };
    delete old.settings['homeOrbit'];
    expect(parseSave(JSON.stringify(old))?.settings.homeOrbit).toBe('classic');
    old.settings['homeOrbit'] = 'sparkly';
    expect(parseSave(JSON.stringify(old))?.settings.homeOrbit).toBe('classic');
    old.settings['homeOrbit'] = 'ball';
    const s = parseSave(JSON.stringify(old));
    expect(s?.settings.homeOrbit).toBe('ball');
    expect(s?.version).toBe(SAVE_VERSION);
  });

  it('SAV-11 unknown or unowned equipped items load as the defaults; unknown owned ids drop', () => {
    const s = valid();
    s.cosmetics = {
      owned: ['ball.cherry', 'ball.bogus', 'trail.comet', 'theme.ember', 'theme.sage', 'hat.top'],
      equipped: { ball: 'ball.lime', trail: 'trail.comet' },
    };
    const r = load(s);
    expect(r?.cosmetics.owned).toEqual([
      'ball.classic',
      'trail.none',
      'ball.cherry',
      'trail.comet',
      'theme.ember',
    ]);
    expect(r?.cosmetics.equipped).toEqual({ ball: 'ball.classic', trail: 'trail.comet' });
    s.cosmetics.equipped = { ball: 'ball.nope', trail: 'trail.nope' };
    expect(load(s)?.cosmetics.equipped).toEqual({ ball: 'ball.classic', trail: 'trail.none' });
  });

  it('SAV-11 a shop theme that is not owned loads as Midnight; an owned one stays', () => {
    const s = valid();
    s.settings = { ...s.settings, theme: 'ember' };
    expect(load(s)?.settings.theme).toBe('midnight');
    s.cosmetics = { ...s.cosmetics, owned: [...s.cosmetics.owned, 'theme.ember'] };
    expect(load(s)?.settings.theme).toBe('ember');
  });

  it('SAV-11 IAP-03 Supporter items load equipped only while Supporter is owned; never stored in owned', () => {
    const s = valid();
    s.cosmetics = {
      owned: ['ball.classic', 'trail.none', 'ball.supporter-prism', 'theme.supporter-gilded'],
      equipped: { ball: 'ball.supporter-prism', trail: 'trail.none' },
    };
    s.settings = { ...s.settings, theme: 'supporter-gilded' };
    const off = load(s);
    expect(off?.cosmetics.owned).toEqual(['ball.classic', 'trail.none']);
    expect(off?.cosmetics.equipped.ball).toBe('ball.classic');
    expect(off?.settings.theme).toBe('midnight');
    s.purchases = { granted: [], revoked: [], supporter: true, supporterGranted: true };
    const on = load(s);
    expect(on?.cosmetics.owned).toEqual(['ball.classic', 'trail.none']);
    expect(on?.cosmetics.equipped.ball).toBe('ball.supporter-prism');
    expect(on?.settings.theme).toBe('supporter-gilded');
  });

  it('SAV-12 reset keeps settings and clears progress; a shop theme falls back', () => {
    const s = valid({
      coins: 400,
      highestUnlocked: 12,
      endless: { best: 50, runs: 7, bestMedium: 0, runsMedium: 0, bestHard: 0, runsHard: 0 },
    });
    s.levels = { '1': { stars: 3, bestTurns: 1 } };
    s.abilitiesUnlocked = ['powerShot', 'shockwave'];
    s.cosmetics = {
      owned: ['ball.classic', 'trail.none', 'ball.cherry', 'theme.ember'],
      equipped: { ball: 'ball.cherry', trail: 'trail.none' },
    };
    s.settings = { ...s.settings, sound: true, aimGuide: 'long', theme: 'sand' };
    s.activeRun = createRun({
      mode: { kind: 'endless' },
      seed: 1,
      ability: 'powerShot',
    }).snapshot();
    const later = '2026-12-07T00:00:00.000Z';
    const r = resetProgress(s, later);
    expect(r).toEqual({ ...defaultSave(later), settings: s.settings });
    s.settings.theme = 'ember';
    expect(resetProgress(s, later).settings.theme).toBe('midnight');
    expect(resetProgress(s, later).settings.sound).toBe(true);
  });

  it('SAV-14 onboarding: both tours unseen in a fresh save, kept by reset; a damaged flag loads as seen', () => {
    expect(defaultSave(new Date(NOW).toISOString()).onboarding).toEqual({
      home: false,
      game: false,
    });
    const s = valid({ coins: 40, onboarding: { home: true, game: false } });
    expect(resetProgress(s, '2026-12-07T00:00:00.000Z').onboarding).toEqual({
      home: true,
      game: false,
    });
    expect(parseSave(JSON.stringify(s))?.onboarding).toEqual({ home: true, game: false });
    const load = (o: unknown) => parseSave(JSON.stringify({ ...s, onboarding: o }))?.onboarding;
    expect(load(undefined)).toEqual({ home: true, game: true });
    expect(load(null)).toEqual({ home: true, game: true });
    expect(load({ home: true })).toEqual({ home: true, game: true });
    expect(load({ home: 'yes', game: false })).toEqual({ home: true, game: false });
  });

  it('SAV-07 replace writes at once and keeps the old primary as .bak', async () => {
    const storage = new FakeStorage();
    const clock = new FakeClock(NOW);
    const store = new SaveStore(storage, clock, valid({ coins: 1 }));
    store.update((s) => {
      s.coins = 2;
    });
    await store.flush();
    const old = storage.data.get(SAVE_KEY);
    await store.replace(valid({ coins: 99 }));
    expect(store.get().coins).toBe(99);
    expect(storage.data.get(BACKUP_KEY)).toBe(old);
    expect((JSON.parse(storage.data.get(SAVE_KEY) ?? 'null') as SaveV6).coins).toBe(99);
  });
});

describe('save robustness (QA batch 4, Tech Spec §6.3)', () => {
  const raw = (s: unknown) => JSON.stringify(s);
  const stored = (storage: FakeStorage, key: string) =>
    JSON.parse(storage.data.get(key) ?? 'null') as SaveV6 | null;

  it('SAV-20 device load clamps values the game never writes instead of dropping the save', () => {
    const base = valid();
    const load = (patch: Record<string, unknown>) => parseSave(raw({ ...base, ...patch }));
    expect(load({ coins: -500 })?.coins).toBe(0);
    expect(load({ coins: 12.5 })?.coins).toBe(12);
    expect(load({ coins: 1e300 })?.coins).toBe(MAX_SAVE_COUNT);
    expect(load({ highestUnlocked: 0 })?.highestUnlocked).toBe(1);
    expect(load({ highestUnlocked: 1e9 })?.highestUnlocked).toBe(LEVEL_COUNT);
    expect(load({ highestUnlocked: 7.9 })?.highestUnlocked).toBe(7);
    const levels = load({
      levels: {
        abc: { stars: 3, bestTurns: 4 },
        '01': { stars: 3, bestTurns: 4 },
        [String(LEVEL_COUNT + 1)]: { stars: 3, bestTurns: 4 },
        '2': { stars: 3, bestTurns: -4 },
        '3': { stars: 7, bestTurns: 2.5 },
        '4': { stars: 'x', bestTurns: 3 },
        '5': { stars: 2, bestTurns: 3 },
      },
    })?.levels;
    expect(levels).toEqual({
      '2': { stars: 3, bestTurns: 1 },
      '3': { stars: 3, bestTurns: 2 },
      '5': { stars: 2, bestTurns: 3 },
    });
    const e = load({
      endless: {
        best: -3,
        runs: 2.5,
        bestMedium: 1e300,
        runsMedium: 'x',
        bestHard: 4,
        runsHard: 5,
      },
    })?.endless;
    expect(e).toEqual({
      best: 0,
      runs: 2,
      bestMedium: MAX_SAVE_COUNT,
      runsMedium: 0,
      bestHard: 4,
      runsHard: 5,
    });
  });

  it('SAV-20 abilities are deduped and kept in the game order on load', () => {
    const s = parseSave(
      raw({ ...valid(), abilitiesUnlocked: ['pierce', 'powerShot', 'pierce', 'powerShot'] }),
    );
    expect(s?.abilitiesUnlocked).toEqual(['powerShot', 'pierce']);
    const junk = parseSave(raw({ ...valid(), abilitiesUnlocked: ['laser', 3] }));
    expect(junk?.abilitiesUnlocked).toEqual(['powerShot']);
  });

  it('SAV-21 one bad field is salvaged; only unreadable coins, levels or progress drop the save', () => {
    const base = valid({ coins: 777, levels: { '1': { stars: 3, bestTurns: 2 } } });
    const wipes = (path: string[], value: unknown) => {
      const c = JSON.parse(raw(base)) as Record<string, unknown>;
      let o = c;
      for (const k of path.slice(0, -1)) o = o[k] as Record<string, unknown>;
      const last = path[path.length - 1] ?? '';
      if (value === undefined) Reflect.deleteProperty(o, last);
      else o[last] = value;
      return parseSave(raw(c));
    };
    // Damage that must not cost the player their progress.
    for (const [path, v] of [
      [['onboarding', 'home'], undefined],
      [['onboarding'], null],
      [['settings', 'aimGuide'], 'medium'],
      [['settings', 'sound'], 'x'],
      [['settings'], null],
      [['createdAt'], null],
      [['updatedAt'], 5],
      [
        ['cosmetics', 'owned'],
        ['ball.classic', null, 'ball.cherry'],
      ],
      [['cosmetics'], 'x'],
      [['cosmetics', 'equipped'], null],
      [['endless', 'bestHard'], undefined],
      [['endless'], null],
      [['abilitiesUnlocked'], null],
      [['levels', '1', 'stars'], null],
    ] as const) {
      const s = wipes([...path], v);
      expect(s, `${path.join('.')} = ${JSON.stringify(v)}`).not.toBeNull();
      expect(s?.coins).toBe(777);
    }
    const s = wipes(['settings', 'aimGuide'], 'medium');
    expect(s?.settings.aimGuide).toBe('short');
    expect(wipes(['onboarding'], null)?.onboarding).toEqual({ home: true, game: true });
    expect(wipes(['createdAt'], null)?.createdAt).toBe(base.updatedAt);
    expect(
      wipes(['cosmetics', 'owned'], ['ball.classic', null, 'ball.cherry'])?.cosmetics.owned,
    ).toEqual(['ball.classic', 'trail.none', 'ball.cherry']);
    expect(wipes(['levels', '1', 'stars'], null)?.levels).toEqual({});
    // Progress that can't be read is not guessed.
    for (const [path, v] of [
      [['coins'], null],
      [['coins'], 'lots'],
      [['levels'], null],
      [['levels'], []],
      [['highestUnlocked'], undefined],
      [['version'], undefined],
    ] as const)
      expect(wipes([...path], v), `${path.join('.')} = ${JSON.stringify(v)}`).toBeNull();
  });

  it('SAV-21 every v1..v4 fixture with any one non-progress field damaged still loads its coins', () => {
    const PROGRESS = new Set(['version', 'coins', 'levels', 'highestUnlocked', 'activeRun']);
    for (const v of [1, 2, 3, 4]) {
      const fixture = JSON.parse(
        readFileSync(new URL(`./fixtures/save.v${v}.json`, import.meta.url), 'utf8'),
      ) as Record<string, unknown>;
      const coins = parseSave(raw(fixture))?.coins;
      expect(coins, `v${v}`).toBeTypeOf('number');
      for (const key of Object.keys(fixture)) {
        if (PROGRESS.has(key)) continue;
        for (const bad of [undefined, null, 'x']) {
          const c = { ...fixture, [key]: bad };
          if (bad === undefined) Reflect.deleteProperty(c, key);
          expect(parseSave(raw(c))?.coins, `v${v} ${key} = ${String(bad)}`).toBe(coins);
        }
      }
    }
  });

  it('SAV-22 an unreadable primary is never copied over a good backup', async () => {
    const storage = new FakeStorage();
    const clock = new FakeClock(NOW);
    const good = valid({ coins: 4321 });
    storage.data.set(SAVE_KEY, '{"version":5,"coins":'); // torn write
    storage.data.set(BACKUP_KEY, raw(good));
    const loaded = await loadSave(storage, clock);
    expect(loaded.recoveredFrom).toBe('backup');
    expect(storage.data.get(QUARANTINE_KEY)).toBe('{"version":5,"coins":');
    const store = new SaveStore(storage, clock, loaded.save);
    // The primary write then fails (storage full, app killed mid-write).
    const set = storage.set.bind(storage);
    storage.set = (k: string, v: string) =>
      k === SAVE_KEY ? Promise.reject(new Error('disk full')) : set(k, v);
    store.update((s) => {
      s.coins += 1;
    });
    await store.flush();
    expect(stored(storage, BACKUP_KEY)?.coins).toBe(4321);
    expect((await loadSave(storage, clock)).save.coins).toBe(4321);
  });

  it('SAV-22 a save from a newer build is quarantined, survives writes, and comes back after the update', async () => {
    const storage = new FakeStorage();
    const clock = new FakeClock(NOW);
    const newer = { ...valid({ coins: 9999 }), version: SAVE_VERSION + 1 };
    storage.data.set(SAVE_KEY, raw(newer));
    storage.data.set(BACKUP_KEY, raw(newer));
    const loaded = await loadSave(storage, clock);
    expect(loaded.recoveredFrom).toBe('defaults');
    expect(loaded.corrupt).toBe(true);
    const store = new SaveStore(storage, clock, loaded.save);
    for (let i = 0; i < 3; i++) {
      store.update((s) => {
        s.settings.sound = !s.settings.sound;
      });
      await store.flush();
    }
    expect(storage.data.get(QUARANTINE_KEY)).toBe(raw(newer));
    // A later torn primary does not push the newer save out of quarantine.
    storage.data.set(SAVE_KEY, 'garbage');
    await loadSave(storage, clock);
    expect(storage.data.get(QUARANTINE_KEY)).toBe(raw(newer));
    // Once a build that reads it starts (simulated: the quarantined save is this version),
    // it is restored over the older-format primary.
    const playable = { ...valid({ coins: 9999 }), version: SAVE_VERSION };
    storage.data.set(QUARANTINE_KEY, raw(playable));
    storage.data.set(SAVE_KEY, raw({ ...valid({ coins: 5 }), version: SAVE_VERSION - 1 }));
    const back = await loadSave(storage, clock);
    expect(back.recoveredFrom).toBe('quarantine');
    expect(back.save.coins).toBe(9999);
    // Same-version primary: the quarantine is left alone.
    storage.data.set(SAVE_KEY, raw(valid({ coins: 6 })));
    expect((await loadSave(storage, clock)).save.coins).toBe(6);
  });

  it('SAV-23 a storage read that fails at launch never writes over the save', async () => {
    const storage = new FakeStorage();
    const clock = new FakeClock(NOW);
    const real = raw(valid({ coins: 4321, highestUnlocked: 80 }));
    storage.data.set(SAVE_KEY, real);
    storage.failReads = true;
    const loaded = await loadSave(storage, clock);
    storage.failReads = false;
    expect(loaded.readFailed).toBe(true);
    const store = new SaveStore(storage, clock, loaded.save, { persist: !loaded.readFailed });
    store.update((s) => {
      s.onboarding.home = true;
    });
    expect(await store.flush()).toBe(false);
    store.update((s) => {
      s.settings.sound = true;
    });
    await store.flush();
    expect(storage.data.get(SAVE_KEY)).toBe(real);
    expect((await loadSave(storage, clock)).save.coins).toBe(4321);
  });

  it('SAV-23 one failed read is retried before giving up', async () => {
    const storage = new FakeStorage();
    storage.data.set(SAVE_KEY, raw(valid({ coins: 12 })));
    const get = storage.get.bind(storage);
    let fails = 1;
    storage.get = (k: string) =>
      fails-- > 0 ? Promise.reject(new Error('bridge not ready')) : get(k);
    const r = await loadSave(storage, new FakeClock(NOW));
    expect(r.readFailed).toBe(false);
    expect(r.save.coins).toBe(12);
  });

  it('SAV-24 flush reports whether the save reached storage; repeated failures are reported once', async () => {
    const storage = new FakeStorage();
    const clock = new FakeClock(NOW);
    const store = new SaveStore(storage, clock, valid());
    const failures: number[] = [];
    store.onPersistFailure(() => failures.push(1));
    const set = storage.set.bind(storage);
    let broken = true;
    storage.set = (k: string, v: string) =>
      broken ? Promise.reject(new Error('disk full')) : set(k, v);
    store.update((s) => {
      s.coins += 8000; // a coin pack
    });
    expect(await store.flush()).toBe(false);
    expect(failures).toHaveLength(0);
    for (let i = 0; i < 3; i++) expect(await store.flush()).toBe(false);
    expect(failures).toHaveLength(1);
    broken = false;
    expect(await store.flush()).toBe(true);
    expect(stored(storage, SAVE_KEY)?.coins).toBe(STARTING_COINS + 8000);
    expect(await store.flush()).toBe(true); // nothing to write
    broken = true;
    store.update((s) => {
      s.coins += 1;
    });
    await store.flush();
    await store.flush();
    expect(failures).toHaveLength(2); // a new run of failures is reported again
  });

  it('SAV-25 save timestamps use the wall clock, not the monotonic game clock', async () => {
    const storage = new FakeStorage();
    // The game clock counts from page load (performance.now); the wall clock is a real date.
    const clock = new FakeClock(12_345, Date.UTC(2026, 11, 10, 9, 0, 0));
    const store = new SaveStore(storage, clock, valid());
    store.update((s) => {
      s.coins += 1;
    });
    await store.flush();
    expect(stored(storage, SAVE_KEY)?.updatedAt).toBe('2026-12-10T09:00:00.000Z');
    const fresh = await loadSave(new FakeStorage(), clock);
    expect(fresh.save.createdAt).toBe('2026-12-10T09:00:00.000Z');
  });
  it('SAV-21 save v6 purchase, daily and Game Center fields are salvaged one by one', () => {
    const s = valid({ coins: 70 });
    const load = (patch: Record<string, unknown>) => parseSave(JSON.stringify({ ...s, ...patch }));
    // Well-formed values load as they are.
    const ok = load({
      purchases: {
        granted: ['t1', 't2'],
        revoked: ['t1'],
        supporter: true,
        supporterGranted: true,
      },
      daily: { day: 4, last: '2026-12-10' },
      freeAbilities: 2,
      gameCenter: { easy: 30, medium: 12, hard: 0, signInBonus: true },
      achievementsPaid: ['bb.ach.levels.1'],
    });
    expect(ok?.purchases).toEqual({
      granted: ['t1', 't2'],
      revoked: ['t1'],
      supporter: true,
      supporterGranted: true,
    });
    expect(ok?.daily).toEqual({ day: 4, last: '2026-12-10' });
    expect(ok?.freeAbilities).toBe(2);
    expect(ok?.gameCenter).toEqual({ easy: 30, medium: 12, hard: 0, signInBonus: true });
    expect(ok?.achievementsPaid).toEqual(['bb.ach.levels.1']);
    // Damaged ones take safe values; the coins survive.
    const bad = load({
      purchases: { granted: 'x', revoked: [1, 't9'], supporter: 'yes' },
      daily: { day: 99, last: 'yesterday' },
      freeAbilities: 50,
      gameCenter: { easy: -4, medium: 'a', hard: 1e12 },
      achievementsPaid: ['bb.ach.levels.1', 'nope', 'bb.ach.levels.1'],
    });
    expect(bad?.coins).toBe(70);
    expect(bad?.purchases).toEqual({
      granted: [],
      revoked: ['t9'],
      supporter: false,
      supporterGranted: false,
    });
    expect(bad?.daily).toEqual({ day: 0, last: null });
    expect(bad?.freeAbilities).toBe(3);
    expect(bad?.gameCenter).toEqual({ easy: 0, medium: 0, hard: 999_999_999, signInBonus: false });
    expect(bad?.achievementsPaid).toEqual(['bb.ach.levels.1']);
    // Missing entirely: the defaults.
    const { purchases, daily, freeAbilities, gameCenter, achievementsPaid, ...bare } = s;
    expect([purchases, daily, freeAbilities, gameCenter, achievementsPaid]).toHaveLength(5);
    const none = parseSave(JSON.stringify(bare));
    expect(none?.purchases).toEqual(defaultSave('').purchases);
    expect(none?.gameCenter).toEqual({ easy: 0, medium: 0, hard: 0, signInBonus: false });
  });

  it('IAP-03 GC-06 GC-07 reset keeps Supporter, the daily streak and the sign-in bonus; clears played bests and paid achievements', () => {
    const s = valid({
      coins: 900,
      purchases: { granted: ['t1'], revoked: [], supporter: true, supporterGranted: true },
      daily: { day: 3, last: '2026-12-10' },
      freeAbilities: 2,
      gameCenter: { easy: 40, medium: 20, hard: 5, signInBonus: true },
      achievementsPaid: ['bb.ach.levels.1'],
    });
    const r = resetProgress(s, '2026-12-11T00:00:00.000Z');
    expect(r.coins).toBe(STARTING_COINS);
    expect(r.purchases).toEqual(s.purchases);
    expect(r.purchases).not.toBe(s.purchases);
    expect(r.daily).toEqual({ day: 3, last: '2026-12-10' });
    expect(r.freeAbilities).toBe(0);
    expect(r.gameCenter).toEqual({ easy: 0, medium: 0, hard: 0, signInBonus: true });
    expect(r.achievementsPaid).toEqual([]);
  });
});
