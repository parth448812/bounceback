import { describe, expect, it } from 'vitest';
import { createRun } from '../core/index';
import { crc32, decodeSave, encodeSave } from './exportCode';
import { SAVE_VERSION } from './migrations';
import { defaultSave, type SaveV3 } from './save';

function sample(): SaveV3 {
  const s = defaultSave('2026-12-06T00:00:00.000Z');
  s.coins = 321;
  s.levels = { '1': { stars: 3, bestTurns: 1 }, '2': { stars: 1, bestTurns: 6 } };
  s.highestUnlocked = 3;
  s.endless = { best: 44, runs: 12 };
  s.cosmetics = {
    owned: ['ball.classic', 'trail.none', 'ball.cherry', 'theme.ember'],
    equipped: { ball: 'ball.cherry', trail: 'trail.none' },
  };
  s.settings.theme = 'ember';
  return s;
}

/** Build a code around an arbitrary JSON payload, with a valid CRC (to reach later checks). */
async function codeFor(json: string): Promise<string> {
  const { deflateSync, strToU8 } = await import('fflate');
  const bytes = deflateSync(strToU8(json));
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
