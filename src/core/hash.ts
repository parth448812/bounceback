// Canonical serialization + FNV-1a 64 (Tech Spec §6.2).
import type { Run, RunConfig, RunState } from './types';

/** Deterministic text for plain data: object keys sorted, numbers via Number#toString. */
export function canonicalize(v: unknown): string {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return Object.is(v, -0) ? '0' : String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) {
    let out = '[';
    for (let i = 0; i < v.length; i++) out += (i > 0 ? ',' : '') + canonicalize(v[i]);
    return `${out}]`;
  }
  const obj = v as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  let out = '{';
  let first = true;
  for (const k of keys) {
    if (obj[k] === undefined) continue;
    out += `${first ? '' : ','}${JSON.stringify(k)}:${canonicalize(obj[k])}`;
    first = false;
  }
  return `${out}}`;
}

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK64 = 0xffffffffffffffffn;

/** FNV-1a 64 over char codes (ASCII as one byte; others high byte then low byte), as 16 hex digits. */
export function fnv1a64(text: string): string {
  let h = FNV_OFFSET;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c > 0x7f) {
      h ^= BigInt(c >>> 8);
      h = (h * FNV_PRIME) & MASK64;
      h ^= BigInt(c & 0xff);
    } else {
      h ^= BigInt(c);
    }
    h = (h * FNV_PRIME) & MASK64;
  }
  return h.toString(16).padStart(16, '0');
}

/** Hash of config + state; only alive balls (sorted by id) enter it. */
export function hashState(config: RunConfig, state: RunState, withTentative: boolean): string {
  const balls = state.balls.filter((b) => b.alive).sort((a, b) => a.id - b.id);
  const pieces = withTentative ? state.pieces : { ...state.pieces, tentative: null };
  return fnv1a64(canonicalize({ config, state: { ...state, balls, pieces } }));
}

export function stateHash(r: Run): string {
  return hashState(r.config, r.state, true);
}
