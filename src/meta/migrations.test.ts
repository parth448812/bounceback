import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../tests/support/fakes';
import { FakeStorage } from '../platform/fake';
import { MIGRATIONS, SAVE_VERSION, migrate } from './migrations';
import { BACKUP_KEY, SAVE_KEY, defaultSave, loadSave, parseSave } from './save';

const DIR = join(import.meta.dirname, 'fixtures');
const read = (f: string): unknown => JSON.parse(readFileSync(join(DIR, f), 'utf8'));

describe('save migrations (Tech Spec §6.3)', () => {
  it('SAV-05 every fixture save.vN.json migrates to save.vN.expected.json', () => {
    const inputs = readdirSync(DIR).filter((f) => /^save\.v\d+\.json$/.test(f));
    // One fixture per migration step.
    expect(inputs.length).toBe(SAVE_VERSION - 1);
    for (let n = 1; n < SAVE_VERSION; n++) expect(typeof MIGRATIONS[n], `v${n}`).toBe('function');
    for (const f of inputs) {
      const expected = read(f.replace('.json', '.expected.json'));
      const m = migrate(read(f));
      expect(m, f).toEqual({ ok: true, value: expected });
      // And the loader accepts it as a current save, filling in the audio settings (SAV-17, SAV-18)
      // text size (SAV-27) and Home orbits look (SAV-28), and the run extras (SAV-26).
      const e = expected as { settings: { sound: boolean } };
      expect(parseSave(JSON.stringify(read(f))), f).toEqual({
        ...e,
        activeMove: null,
        activeRecorded: null,
        settings: {
          music: e.settings.sound,
          sfxVolume: 8,
          musicVolume: 6,
          menuTrack: 'orbit',
          textSize: 'standard',
          homeOrbit: 'classic',
          ...e.settings,
        },
      });
    }
  });

  it('SAV-05 v5 → v6 copies the Endless bests into the Game Center played bests (GC-02)', () => {
    const m = migrate(read('save.v5.json'));
    expect(m.ok).toBe(true);
    const v = (m as { value: Record<string, unknown> }).value;
    expect(v['version']).toBe(6);
    expect(v['gameCenter']).toEqual({ easy: 120, medium: 61, hard: 17, signInBonus: false });
    expect(v['purchases']).toEqual({
      granted: [],
      revoked: [],
      supporter: false,
      supporterGranted: false,
    });
    expect(v['daily']).toEqual({ day: 0, last: null });
    expect(v['freeAbilities']).toBe(0);
    expect(v['achievementsPaid']).toEqual([]);
  });

  it('SAV-05 a current save passes through; a future or missing version is rejected', () => {
    const cur = defaultSave('2026-12-06T00:00:00.000Z');
    expect(migrate(cur)).toEqual({ ok: true, value: cur });
    expect(migrate({ ...cur, version: SAVE_VERSION + 1 })).toEqual({ ok: false, error: 'VERSION' });
    expect(migrate({ ...cur, version: 0 })).toEqual({ ok: false, error: 'SCHEMA' });
    expect(migrate({ ...cur, version: '2' })).toEqual({ ok: false, error: 'SCHEMA' });
    expect(migrate([])).toEqual({ ok: false, error: 'SCHEMA' });
  });

  it('SAV-05 a future-version primary is not loaded; the backup is used', async () => {
    const storage = new FakeStorage();
    const future = { ...defaultSave('2026-12-06T00:00:00.000Z'), version: 99, coins: 5 };
    storage.data.set(SAVE_KEY, JSON.stringify(future));
    storage.data.set(BACKUP_KEY, JSON.stringify(read('save.v1.json')));
    const r = await loadSave(storage, new FakeClock(0));
    expect(r.recoveredFrom).toBe('backup');
    expect(r.save.version).toBe(SAVE_VERSION);
    expect(r.save.coins).toBe(137);
  });
});
