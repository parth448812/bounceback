// Save export codes (Tech Spec §6.3): "BB1." + base64url(deflateRaw(JSON)) + "." + CRC-32 hex.
// The CRC covers the payload text, so a damaged code is caught before decoding.
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { validateSave, type SaveV2 } from './save';

export type ImportError = 'PREFIX' | 'CRC' | 'VERSION' | 'SCHEMA';
export type DecodeResult = { ok: true; value: SaveV2 } | { ok: false; error: ImportError };

const PREFIX = 'BB1';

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

/** The save as a code. The in-progress run stays on the device. */
export function encodeSave(save: SaveV2): string {
  const payload = toBase64Url(deflateSync(strToU8(JSON.stringify({ ...save, activeRun: null }))));
  return `${PREFIX}.${payload}.${hex8(crc32(payload))}`;
}

/** Check and decode a pasted code: prefix, then CRC, then version, then schema. */
export function decodeSave(code: string): DecodeResult {
  const parts = code.replace(/\s+/g, '').split('.');
  if (parts.length !== 3 || parts[0] !== PREFIX) return { ok: false, error: 'PREFIX' };
  const payload = parts[1] ?? '';
  const crc = parts[2] ?? '';
  if (!/^[0-9a-f]{8}$/i.test(crc) || parseInt(crc, 16) !== crc32(payload))
    return { ok: false, error: 'CRC' };
  let json: unknown;
  try {
    json = JSON.parse(strFromU8(inflateSync(fromBase64Url(payload))));
  } catch {
    return { ok: false, error: 'SCHEMA' };
  }
  const r = validateSave(json);
  if (!r.ok) return r;
  return { ok: true, value: { ...r.value, activeRun: null } };
}
