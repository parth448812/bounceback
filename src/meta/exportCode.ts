// Save export codes (Tech Spec §6.3): "BB1." + base64url(deflateRaw(JSON)) + "." + CRC-32 hex.
// The CRC covers the payload text, so a damaged code is caught before decoding.
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { DEFAULT_BALL, isSupporterItem } from '../content/cosmetics';
import { DEFAULT_THEME, isSupporterTheme } from '../content/themes';
import { migrate } from './migrations';
import { MAX_SAVE_COUNT, isCompleteSave, validateSave, type SaveV6 } from './save';

export type ImportError = 'PREFIX' | 'CRC' | 'VERSION' | 'SCHEMA';
export type DecodeResult = { ok: true; value: SaveV6 } | { ok: false; error: ImportError };

const PREFIX = 'BB1';

// Import limits (Tech Spec §6.3). A real code is ~2 KB and inflates to ~6 KB, so these leave
// lots of headroom while keeping a pasted code from eating memory (deflate bombs) or carrying
// values the game never writes.
/** Longest accepted code, whitespace removed. */
export const MAX_CODE_LENGTH = 32 * 1024;
/** Most bytes a payload may inflate to. */
export const MAX_INFLATED_BYTES = 256 * 1024;
/** Upper bound for coins and Endless stats in an imported save. */
export const MAX_IMPORT_COUNT = MAX_SAVE_COUNT;

/**
 * Fields that stay with the device on import (SAV-19, RULE-META-17): a code is public, unsigned
 * text, so it never moves coins (or, from save v6, purchase, reward and Game Center state).
 */
export const DEVICE_FIELDS = [
  'coins',
  'activeRun',
  'activeMove',
  'activeRecorded',
  'activeRewind',
  'onboarding',
  // Save v6 (M8): bought, rewarded and Game Center fields never travel in a code (Tech Spec §6.3).
  'purchases',
  'daily',
  'freeAbilities',
  'gameCenter',
  'achievementsPaid',
] as const;
/** Save v6 device fields a code never carries (the run fields are written as null). */
const NOT_EXPORTED: readonly string[] = DEVICE_FIELDS.slice(6);
const MAX_LEVEL_ID = 999;
const MAX_TURNS = 9_999;
const MAX_TEXT = 64;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

let table: Uint32Array | null = null;

/** CRC-32 (IEEE) of an ASCII/Latin-1 string. */
export function crc32(s: string): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < s.length; i++)
    crc = (table[(crc ^ s.charCodeAt(i)) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const hex8 = (n: number) => n.toString(16).padStart(8, '0');

/** The save as a code. The in-progress run and Supporter items stay on the device. */
export function encodeSave(save: SaveV6): string {
  // Bought, rewarded and Game Center fields stay on the device (GC-02, IAP-03, DLY-04).
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(save)) if (!NOT_EXPORTED.includes(k)) out[k] = v;
  Object.assign(out, {
    activeRun: null,
    activeMove: null,
    activeRecorded: null,
    activeRewind: null,
  });
  // Supporter items belong to the device's Supporter pack: the code names Classic / Midnight.
  const eq = save.cosmetics.equipped;
  out['cosmetics'] = {
    owned: save.cosmetics.owned.filter((id) => !isSupporterItem(id)),
    equipped: { ...eq, ball: isSupporterItem(eq.ball) ? DEFAULT_BALL : eq.ball },
  };
  if (isSupporterTheme(save.settings.theme))
    out['settings'] = { ...save.settings, theme: DEFAULT_THEME };
  const payload = toBase64Url(deflateSync(strToU8(JSON.stringify(out))));
  return `${PREFIX}.${payload}.${hex8(crc32(payload))}`;
}

/** Inflate into a fixed buffer; null if the data is bad or would pass MAX_INFLATED_BYTES. */
function boundedInflate(bytes: Uint8Array): Uint8Array | null {
  // One spare byte: filling the whole buffer means the output was cut short.
  const out = inflateSync(bytes, { out: new Uint8Array(MAX_INFLATED_BYTES + 1) });
  return out.length > MAX_INFLATED_BYTES ? null : out;
}

/** JSON.parse reviver: rejects keys that could reach an object's prototype. */
function noPrototypeKeys(this: unknown, key: string, value: unknown): unknown {
  if (FORBIDDEN_KEYS.has(key)) throw new Error('forbidden key');
  return value;
}

const isCount = (n: number, max: number) => Number.isSafeInteger(n) && n >= 0 && n <= max;
const isLevelId = (k: string) => /^[1-9]\d{0,2}$/.test(k);

/** Ranges the game itself never leaves (checked before validateSave clamps anything). */
function withinImportLimits(s: SaveV6): boolean {
  return (
    isCount(s.coins, MAX_IMPORT_COUNT) &&
    isCount(s.highestUnlocked, MAX_LEVEL_ID) &&
    s.highestUnlocked >= 1 &&
    isCount(s.endless.best, MAX_IMPORT_COUNT) &&
    isCount(s.endless.runs, MAX_IMPORT_COUNT) &&
    isCount(s.endless.bestMedium, MAX_IMPORT_COUNT) &&
    isCount(s.endless.runsMedium, MAX_IMPORT_COUNT) &&
    isCount(s.endless.bestHard, MAX_IMPORT_COUNT) &&
    isCount(s.endless.runsHard, MAX_IMPORT_COUNT) &&
    s.createdAt.length <= MAX_TEXT &&
    s.updatedAt.length <= MAX_TEXT &&
    Object.entries(s.levels).every(
      ([id, l]) => isLevelId(id) && isCount(l.bestTurns, MAX_TURNS) && l.bestTurns >= 1,
    )
  );
}

/** Check and decode a pasted code: prefix, then CRC, then version, then schema and limits. */
export function decodeSave(code: string): DecodeResult {
  const compact = code.replace(/\s+/g, '');
  const parts = compact.split('.');
  if (parts.length !== 3 || parts[0] !== PREFIX) return { ok: false, error: 'PREFIX' };
  if (compact.length > MAX_CODE_LENGTH) return { ok: false, error: 'SCHEMA' };
  const payload = parts[1] ?? '';
  const crc = parts[2] ?? '';
  if (!/^[0-9a-f]{8}$/i.test(crc) || parseInt(crc, 16) !== crc32(payload))
    return { ok: false, error: 'CRC' };
  let json: unknown;
  try {
    const bytes = boundedInflate(fromBase64Url(payload));
    if (bytes === null) return { ok: false, error: 'SCHEMA' };
    json = JSON.parse(strFromU8(bytes), noPrototypeKeys);
  } catch {
    return { ok: false, error: 'SCHEMA' };
  }
  // Import is strict: every field typed and in range, nothing salvaged (Tech Spec §6.3).
  const m = migrate(json);
  if (!m.ok) return m;
  if (!isCompleteSave(m.value) || !withinImportLimits(m.value as unknown as SaveV6))
    return { ok: false, error: 'SCHEMA' };
  // Then the device rules: levels past LEVEL_COUNT dropped, abilities deduped (SAV-19, SAV-20).
  const r = validateSave(json);
  if (!r.ok) return r;
  return {
    ok: true,
    value: {
      ...r.value,
      activeRun: null,
      activeMove: null,
      activeRecorded: null,
      activeRewind: null,
    },
  };
}

/** The save after importing `imported` on this device: its DEVICE_FIELDS stay (SAV-19). */
export function importMerge(device: SaveV6, imported: SaveV6): SaveV6 {
  return {
    ...imported,
    coins: device.coins,
    activeRun: device.activeRun,
    activeMove: device.activeMove,
    activeRecorded: device.activeRecorded,
    activeRewind: device.activeRewind,
    onboarding: { ...device.onboarding },
    purchases: {
      ...device.purchases,
      granted: [...device.purchases.granted],
      revoked: [...device.purchases.revoked],
    },
    daily: { ...device.daily },
    freeAbilities: device.freeAbilities,
    gameCenter: { ...device.gameCenter },
    achievementsPaid: [...device.achievementsPaid],
  };
}
