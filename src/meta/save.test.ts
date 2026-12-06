import { describe, expect, it } from 'vitest';
import { createRun } from '../core/index';
import { FakeClock } from '../../tests/support/fakes';
import { FakeStorage } from '../platform/fake';
import { BACKUP_KEY, SAVE_KEY, SaveStore, defaultSave, loadSave, type SaveV1 } from './save';

const NOW = Date.UTC(2026, 11, 6, 12, 0, 0);

function valid(patch: Partial<SaveV1> = {}): SaveV1 {
  return { ...defaultSave(new Date(NOW).toISOString()), ...patch };
}

describe('save basics (Tech Spec §6.3)', () => {
  it('SAV-01 empty storage loads defaults', async () => {
    const storage = new FakeStorage();
    const r = await loadSave(storage, new FakeClock(NOW));
    expect(r.recoveredFrom).toBe('defaults');
    expect(r.corrupt).toBe(false);
    expect(r.save.version).toBe(1);
    expect(r.save.coins).toBe(0);
    expect(r.save.endless).toEqual({ best: 0, runs: 0 });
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
    expect(r.save.coins).toBe(0);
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
    const primary = JSON.parse(storage.data.get(SAVE_KEY) ?? 'null') as SaveV1;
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
    expect((JSON.parse(storage.data.get(SAVE_KEY) ?? 'null') as SaveV1).coins).toBe(9);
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
