import fc from 'fast-check';
import { deflateSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createRun } from '../core/index';
import { LEVEL_COUNT } from '../content/levels/index';
import {
  DEVICE_FIELDS,
  MAX_CODE_LENGTH,
  MAX_IMPORT_COUNT,
  MAX_INFLATED_BYTES,
  crc32,
  decodeSave,
  encodeSave,
  importMerge,
} from './exportCode';
import { SAVE_VERSION } from './migrations';
import { defaultSave, type SaveV6 } from './save';

function sample(): SaveV6 {
  const s = defaultSave('2026-12-06T00:00:00.000Z');
  s.coins = 321;
  s.levels = { '1': { stars: 3, bestTurns: 1 }, '2': { stars: 1, bestTurns: 6 } };
  s.highestUnlocked = 3;
  s.endless = { best: 44, runs: 12, bestMedium: 0, runsMedium: 0, bestHard: 0, runsHard: 0 };
  s.cosmetics = {
    owned: ['ball.classic', 'trail.none', 'ball.cherry', 'theme.ember'],
    equipped: { ball: 'ball.cherry', trail: 'trail.none' },
  };
  s.settings.theme = 'ember';
  return s;
}

/** Build a code around an arbitrary JSON payload, with a valid CRC (to reach later checks). */
async function codeFor(json: string): Promise<string> {
  return Promise.resolve(codeForBytes(deflateSync(strToU8(json))));
}

/** A code around raw (already deflated, or junk) payload bytes, with a valid CRC. */
function codeForBytes(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  const payload = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `BB1.${payload}.${crc32(payload).toString(16).padStart(8, '0')}`;
}

describe('save export code (Tech Spec §6.3)', () => {
  it('SAV-07 crc32 matches the standard check value', () => {
    expect(crc32('123456789')).toBe(0xcbf43926);
    expect(crc32('')).toBe(0);
  });

  it('SAV-07 export/import round-trip; activeRun is left out; whitespace is ignored', () => {
    const s = sample();
    s.activeRun = createRun({
      mode: { kind: 'endless' },
      seed: 3,
      ability: 'powerShot',
    }).snapshot();
    const code = encodeSave(s);
    expect(code).toMatch(/^BB1\.[A-Za-z0-9_-]+\.[0-9a-f]{8}$/);
    const back = decodeSave(code);
    expect(back).toEqual({ ok: true, value: { ...s, activeRun: null } });
    const spaced = `  ${code.slice(0, 20)}\n ${code.slice(20, 50)} \t${code.slice(50)}\n`;
    expect(decodeSave(spaced)).toEqual(back);
  });

  it('SAV-07 a bad prefix, CRC, future version and invalid schema each fail distinctly', async () => {
    const code = encodeSave(sample());
    expect(decodeSave('hello')).toEqual({ ok: false, error: 'PREFIX' });
    expect(decodeSave(code.replace('BB1.', 'BB2.'))).toEqual({ ok: false, error: 'PREFIX' });
    expect(decodeSave(`${code}.x`)).toEqual({ ok: false, error: 'PREFIX' });
    // Flip one payload character.
    const i = 10;
    const flipped = code.slice(0, i) + (code[i] === 'A' ? 'B' : 'A') + code.slice(i + 1);
    expect(decodeSave(flipped)).toEqual({ ok: false, error: 'CRC' });
    expect(decodeSave(code.slice(0, -8) + '00000000')).toEqual({ ok: false, error: 'CRC' });
    const future = { ...sample(), version: SAVE_VERSION + 1 };
    expect(decodeSave(await codeFor(JSON.stringify(future)))).toEqual({
      ok: false,
      error: 'VERSION',
    });
    const bad = { ...sample(), coins: 'lots' };
    expect(decodeSave(await codeFor(JSON.stringify(bad)))).toEqual({ ok: false, error: 'SCHEMA' });
    expect(decodeSave(await codeFor('not json'))).toEqual({ ok: false, error: 'SCHEMA' });
    // Valid CRC over a payload that isn't deflate data.
    expect(decodeSave(`BB1.abcd.${crc32('abcd').toString(16).padStart(8, '0')}`)).toEqual({
      ok: false,
      error: 'SCHEMA',
    });
  });

  it('SAV-07 an old (v1) save inside a code is migrated on import', async () => {
    const v1 = {
      ...sample(),
      version: 1,
      cosmetics: {
        owned: ['ball.default', 'trail.none', 'theme.default'],
        equipped: { ball: 'ball.default', trail: 'trail.none', theme: 'theme.default' },
      },
      settings: { ...sample().settings, theme: 'sand' },
    };
    const r = decodeSave(await codeFor(JSON.stringify(v1)));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.version).toBe(SAVE_VERSION);
      expect(r.value.cosmetics.equipped).toEqual({ ball: 'ball.classic', trail: 'trail.none' });
      expect(r.value.coins).toBe(321);
    }
  });
});

describe('save export code fuzzing (Tech Spec §6.3 import limits)', () => {
  const ERRORS = ['PREFIX', 'CRC', 'VERSION', 'SCHEMA'];
  const RUNS = { numRuns: 300 };

  /** decodeSave never throws and always answers with ok or one of the four errors. */
  function settled(code: string): ReturnType<typeof decodeSave> {
    const r = decodeSave(code);
    if (!r.ok) expect(ERRORS).toContain(r.error);
    return r;
  }

  const syncCode = (v: unknown): string => codeForBytes(deflateSync(strToU8(JSON.stringify(v))));

  it('SAV-13 arbitrary text never throws', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 400 }), (s) => {
        settled(s);
        settled(`BB1.${s}`);
        settled(`BB1.${s}.${crc32(s).toString(16).padStart(8, '0')}`);
      }),
      RUNS,
    );
  });

  it('SAV-13 arbitrary payload bytes with a valid CRC never throw', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 600 }), (bytes) => {
        settled(codeForBytes(bytes));
        settled(codeForBytes(deflateSync(bytes)));
      }),
      RUNS,
    );
  });

  it('SAV-13 arbitrary JSON in a valid code never throws and never imports', () => {
    fc.assert(
      fc.property(fc.jsonValue({ maxDepth: 6 }), (v) => {
        expect(settled(syncCode(v)).ok).toBe(false);
      }),
      RUNS,
    );
  });

  it('SAV-13 a valid save with one field replaced by arbitrary JSON never throws', () => {
    const keys = Object.keys(sample());
    fc.assert(
      fc.property(fc.constantFrom(...keys), fc.jsonValue({ maxDepth: 4 }), (k, v) => {
        settled(syncCode({ ...sample(), [k]: v }));
      }),
      RUNS,
    );
  });

  it('SAV-13 any one-character change to a code is rejected or decodes to the same save', () => {
    const code = encodeSave(sample());
    const same = decodeSave(code);
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.';
    fc.assert(
      fc.property(
        fc.nat({ max: code.length - 1 }),
        fc.constantFrom(...alphabet.split('')),
        (i, ch) => {
          const r = settled(code.slice(0, i) + ch + code.slice(i + 1));
          if (r.ok) expect(r).toEqual(same);
        },
      ),
      RUNS,
    );
  });

  it('SAV-13 deeply nested JSON is rejected without throwing', () => {
    const deep = '['.repeat(200_000) + ']'.repeat(200_000);
    expect(decodeSave(codeForBytes(deflateSync(strToU8(deep))))).toEqual({
      ok: false,
      error: 'SCHEMA',
    });
  });

  it('SAV-13 an over-long code is rejected before it is decoded', () => {
    const long = `BB1.${'A'.repeat(MAX_CODE_LENGTH)}.00000000`;
    expect(decodeSave(long)).toEqual({ ok: false, error: 'SCHEMA' });
    // Whitespace does not count toward the limit.
    const spaced = encodeSave(sample()).split('').join(' '.repeat(80));
    expect(spaced.length).toBeGreaterThan(MAX_CODE_LENGTH);
    expect(decodeSave(spaced).ok).toBe(true);
  });

  it('SAV-13 a deflate bomb is rejected without inflating it all', () => {
    // 64 MiB of zeros deflates to ~65 KB; a few hundred KB inflates to gigabytes.
    const bomb = deflateSync(new Uint8Array(MAX_INFLATED_BYTES * 4));
    const code = codeForBytes(bomb);
    expect(code.length).toBeLessThan(MAX_CODE_LENGTH);
    expect(decodeSave(code)).toEqual({ ok: false, error: 'SCHEMA' });
    // A valid save padded past the limit is rejected too.
    const padded = JSON.stringify({ ...sample(), pad: ' '.repeat(MAX_INFLATED_BYTES) });
    expect(decodeSave(syncCode(JSON.parse(padded)))).toEqual({ ok: false, error: 'SCHEMA' });
  });

  it('SAV-13 out-of-range numbers and level ids are rejected', () => {
    const bad: Array<(s: SaveV6) => void> = [
      (s) => (s.coins = -1),
      (s) => (s.coins = 1.5),
      (s) => (s.coins = MAX_IMPORT_COUNT + 1),
      (s) => (s.highestUnlocked = 0),
      (s) => (s.highestUnlocked = 1000),
      (s) => (s.highestUnlocked = 2.5),
      (s) =>
        (s.endless = { best: -3, runs: 1, bestMedium: 0, runsMedium: 0, bestHard: 0, runsHard: 0 }),
      (s) =>
        (s.endless = {
          best: 1,
          runs: 1e300,
          bestMedium: 0,
          runsMedium: 0,
          bestHard: 0,
          runsHard: 0,
        }),
      (s) =>
        (s.endless = { best: 1, runs: 1, bestMedium: 0, runsMedium: -2, bestHard: 0, runsHard: 0 }),
      (s) =>
        (s.endless = {
          best: 1,
          runs: 1,
          bestMedium: 0,
          runsMedium: 0,
          bestHard: 0,
          runsHard: 1e300,
        }),
      (s) =>
        (s.endless = { best: 1, runs: 1, bestMedium: -1, runsMedium: 0, bestHard: 0, runsHard: 0 }),
      (s) =>
        (s.endless = {
          best: 1,
          runs: 1,
          bestMedium: 0,
          runsMedium: 0,
          bestHard: 1e300,
          runsHard: 0,
        }),
      (s) => (s.levels = { '0': { stars: 1, bestTurns: 3 } }),
      (s) => (s.levels = { '01': { stars: 1, bestTurns: 3 } }),
      (s) => (s.levels = { '1000': { stars: 1, bestTurns: 3 } }),
      (s) => (s.levels = { x: { stars: 1, bestTurns: 3 } }),
      (s) => (s.levels = { '2': { stars: 1, bestTurns: 0 } }),
      (s) => (s.levels = { '2': { stars: 1, bestTurns: 1.5 } }),
      (s) => (s.createdAt = 'x'.repeat(65)),
    ];
    for (const change of bad) {
      const s = sample();
      change(s);
      expect(decodeSave(syncCode(s)), change.toString()).toEqual({ ok: false, error: 'SCHEMA' });
    }
  });

  it('SAV-13 __proto__ and constructor keys are rejected and never reach a prototype', () => {
    for (const json of [
      JSON.stringify(sample()).replace(
        '"levels":{',
        '"levels":{"__proto__":{"stars":3,"bestTurns":1},',
      ),
      JSON.stringify(sample()).replace('"coins":', '"__proto__":{"polluted":true},"coins":'),
      JSON.stringify(sample()).replace(
        '"levels":{',
        '"levels":{"constructor":{"stars":3,"bestTurns":1},',
      ),
    ]) {
      const r = decodeSave(codeForBytes(deflateSync(strToU8(json))));
      expect(r.ok).toBe(false);
      expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
      expect(({} as Record<string, unknown>)['stars']).toBeUndefined();
    }
  });
});

describe('save code import policy (QA batch 3, Tech Spec §6.3)', () => {
  it('SAV-19 importMerge keeps the device coins, run and tours; the code brings progress and items', () => {
    const device = defaultSave('2026-12-10T00:00:00.000Z');
    device.coins = 40;
    device.onboarding = { home: true, game: false };
    const code = sample();
    code.coins = 999_999_999;
    const merged = importMerge(device, code);
    expect(merged.coins).toBe(40);
    expect(merged.onboarding).toEqual({ home: true, game: false });
    expect(merged.activeRun).toBe(device.activeRun);
    expect(merged.levels).toEqual(code.levels);
    expect(merged.endless).toEqual(code.endless);
    expect(merged.cosmetics).toEqual(code.cosmetics);
    expect(merged.settings.theme).toBe('ember');
    expect(DEVICE_FIELDS).toEqual([
      'coins',
      'activeRun',
      'activeMove',
      'activeRecorded',
      'activeRewind',
      'onboarding',
      'purchases',
      'daily',
      'freeAbilities',
      'gameCenter',
      'achievementsPaid',
    ]);
  });

  it('SAV-19 levels past the last shipped level are dropped and highestUnlocked is clamped', () => {
    const s = sample();
    s.highestUnlocked = 999;
    for (let id = 1; id <= 999; id++) s.levels[String(id)] = { stars: 3, bestTurns: 1 };
    const r = decodeSave(encodeSave(s));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.highestUnlocked).toBe(LEVEL_COUNT);
    expect(Object.keys(r.value.levels)).toHaveLength(LEVEL_COUNT);
    const stars = Object.values(r.value.levels).reduce((n, l) => n + l.stars, 0);
    expect(stars).toBe(3 * LEVEL_COUNT);
  });

  it('SAV-20 an imported save lists each ability once', () => {
    const s = sample();
    s.abilitiesUnlocked = ['powerShot', 'powerShot', 'shockwave', 'powerShot'];
    const r = decodeSave(encodeSave(s));
    expect(r.ok && r.value.abilitiesUnlocked).toEqual(['powerShot', 'shockwave']);
  });
  it('IAP-03 SAV-19 a code never carries Supporter items: they import as Classic and Midnight', () => {
    const code = sample();
    code.purchases = { granted: [], revoked: [], supporter: true, supporterGranted: true };
    code.cosmetics.equipped.ball = 'ball.supporter-prism';
    code.settings = { ...code.settings, theme: 'supporter-gilded' };
    const text = encodeSave(code);
    const r = decodeSave(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.cosmetics.equipped.ball).toBe('ball.classic');
    expect(r.value.cosmetics.owned).not.toContain('ball.supporter-prism');
    expect(r.value.settings.theme).toBe('midnight');
    // The written code itself names no Supporter item.
    const inflated = JSON.stringify(r.value);
    expect(inflated).not.toMatch(/supporter-/);
    expect(encodeSave(code)).toBe(
      encodeSave({
        ...code,
        cosmetics: {
          ...code.cosmetics,
          equipped: { ...code.cosmetics.equipped, ball: 'ball.classic' },
        },
        settings: { ...code.settings, theme: 'midnight' },
      }),
    );
  });

  it('GC-02 IAP-03 DLY-04 codes carry no purchase, reward or Game Center field; import keeps the device ones', () => {
    const code = sample();
    code.endless = {
      best: 500,
      runs: 9,
      bestMedium: 400,
      runsMedium: 1,
      bestHard: 300,
      runsHard: 1,
    };
    code.purchases = { granted: ['a'], revoked: [], supporter: true, supporterGranted: true };
    code.daily = { day: 6, last: '2026-12-10' };
    code.freeAbilities = 3;
    code.gameCenter = { easy: 500, medium: 400, hard: 300, signInBonus: true };
    code.achievementsPaid = ['bb.ach.levels.1'];
    const text = encodeSave(code);
    const r = decodeSave(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Left out of the code: the decoded save has only the defaults.
    const d = defaultSave('');
    expect(r.value.purchases).toEqual(d.purchases);
    expect(r.value.daily).toEqual(d.daily);
    expect(r.value.freeAbilities).toBe(0);
    expect(r.value.achievementsPaid).toEqual([]);
    const device = defaultSave('2026-12-11T00:00:00.000Z');
    device.gameCenter = { easy: 12, medium: 3, hard: 0, signInBonus: true };
    device.purchases = { granted: ['b'], revoked: [], supporter: false, supporterGranted: false };
    device.daily = { day: 2, last: '2026-12-11' };
    device.freeAbilities = 1;
    device.achievementsPaid = ['bb.ach.levels.24'];
    const merged = importMerge(device, r.value);
    // The code's higher Endless bests come along, but never reach the played bests.
    expect(merged.endless.best).toBe(500);
    expect(merged.gameCenter).toEqual(device.gameCenter);
    expect(merged.purchases).toEqual(device.purchases);
    expect(merged.daily).toEqual(device.daily);
    expect(merged.freeAbilities).toBe(1);
    expect(merged.achievementsPaid).toEqual(['bb.ach.levels.24']);
  });
});
