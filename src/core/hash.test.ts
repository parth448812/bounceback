import { describe, expect, it } from 'vitest';
import { canonicalize, fnv1a64 } from './hash';
import { createRun, stateHash } from './index';

describe('state hash (Tech Spec §6.2)', () => {
  it('HSH-01 canonical serialization is insertion-order independent', () => {
    const a = { x: 1, nested: { p: [1, 2, { q: null, r: 'z' }], o: true }, n: -0 };
    const b = { n: 0, nested: { o: true, p: [1, 2, { r: 'z', q: null }] }, x: 1 };
    expect(canonicalize(a)).toBe(canonicalize(b));
    expect(canonicalize([1, 2])).not.toBe(canonicalize([2, 1]));
    expect(canonicalize({ v: Number.POSITIVE_INFINITY })).toBe('{"v":Infinity}');
  });

  it('HSH-01 FNV-1a 64 known answers', () => {
    expect(fnv1a64('')).toBe('cbf29ce484222325');
    expect(fnv1a64('a')).toBe('af63dc4c8601ec8c');
    expect(fnv1a64('foobar')).toBe('85944171f73967e8');
  });

  it('HSH-01 stateHash is a 16-hex-digit hash that depends on the seed', () => {
    const a = createRun({ mode: { kind: 'endless' }, seed: 1, ability: 'powerShot' });
    const b = createRun({ mode: { kind: 'endless' }, seed: 1, ability: 'powerShot' });
    const c = createRun({ mode: { kind: 'endless' }, seed: 2, ability: 'powerShot' });
    expect(stateHash(a)).toMatch(/^[0-9a-f]{16}$/);
    expect(stateHash(a)).toBe(stateHash(b));
    expect(stateHash(a)).not.toBe(stateHash(c));
  });
});
