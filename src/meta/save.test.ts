import { describe, expect, it } from 'vitest';
import { createRun } from '../core/index';
import { FakeClock } from '../../tests/support/fakes';
import { FakeStorage } from '../platform/fake';
import { SAVE_VERSION } from './migrations';
import {
  BACKUP_KEY,
  SAVE_KEY,
  SaveStore,
  defaultSave,
  STARTING_COINS,
  loadSave,
  parseSave,
  resetProgress,
  type SaveV5,
} from './save';

const NOW = Date.UTC(2026, 11, 6, 12, 0, 0);

function valid(patch: Partial<SaveV5> = {}): SaveV5 {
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
    const primary = JSON.parse(storage.data.get(SAVE_KEY) ?? 'null') as SaveV5;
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
    expect((JSON.parse(storage.data.get(SAVE_KEY) ?? 'null') as SaveV5).coins).toBe(9);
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

  it('SAV-15 Endless defaults to Easy; an unknown difficulty loads as Easy; a save missing bestHard is rejected', () => {
    const d = valid();
    expect(d.settings.difficulty).toBe('easy');
    const odd = JSON.parse(JSON.stringify(valid())) as Record<string, Record<string, unknown>>;
    (odd['settings'] as Record<string, unknown>)['difficulty'] = 'nightmare';
    expect(parseSave(JSON.stringify(odd))?.settings.difficulty).toBe('easy');
    const noBest = JSON.parse(JSON.stringify(valid())) as Record<string, Record<string, unknown>>;
    delete (noBest['endless'] as Record<string, unknown>)['bestHard'];
    expect(parseSave(JSON.stringify(noBest))).toBeNull();
  });

  it('SAV-16 v5: each difficulty keeps its own best and run count; a save missing runsHard is rejected', () => {
    const d = valid();
    expect(d.version).toBe(5);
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
    expect(parseSave(JSON.stringify(noRuns))).toBeNull();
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
    expect(loaded?.version).toBe(5);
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
    expect(s?.version).toBe(5);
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

  it('SAV-14 onboarding: both tours unseen in a fresh save, kept by reset, checked on load', () => {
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
    for (const bad of [undefined, null, { home: true }, { home: 'yes', game: false }])
      expect(parseSave(JSON.stringify({ ...s, onboarding: bad })), JSON.stringify(bad)).toBeNull();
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
    expect((JSON.parse(storage.data.get(SAVE_KEY) ?? 'null') as SaveV5).coins).toBe(99);
  });
});
