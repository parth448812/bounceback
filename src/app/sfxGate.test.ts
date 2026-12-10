import { describe, expect, it } from 'vitest';
import { MAX_VOICES, SFX_MIN_GAP_MS, SfxGate } from './sfxGate';

function setup(on = true) {
  const played: string[] = [];
  let enabled = on;
  const semis: number[] = [];
  const gate = new SfxGate(
    {
      play: (id, s = 0) => {
        played.push(id);
        semis.push(s);
      },
    },
    () => enabled,
  );
  return { gate, played, semis, set: (v: boolean) => (enabled = v) };
}

describe('SFX gate (Tech Spec §7.6)', () => {
  it('SFX-02 each sound plays at most once per its gap, voices are capped, and nothing plays with Sound off', () => {
    const t = setup();
    expect(t.gate.play('hit', 1000, 7)).toBe(true);
    expect(t.gate.play('hit', 1000 + SFX_MIN_GAP_MS.hit - 1)).toBe(false);
    expect(t.played).toEqual(['hit']);
    expect(t.semis).toEqual([7]);
    t.gate.play('pop', 1001);
    expect(t.played).toEqual(['hit', 'pop']);
    t.gate.play('hit', 1000 + SFX_MIN_GAP_MS.hit);
    expect(t.played).toEqual(['hit', 'pop', 'hit']);

    // Voice cap: distinct sounds in one frame stop at MAX_VOICES until earlier voices age out.
    const v = setup();
    const ids = ['hit', 'pop', 'boing', 'ring', 'coin', 'laser', 'boom', 'boost', 'split'] as const;
    for (const id of ids) v.gate.play(id, 0);
    expect(v.played.length).toBe(MAX_VOICES);
    v.gate.play('portal', 2000);
    expect(v.played.at(-1)).toBe('portal');

    const off = setup(false);
    off.gate.play('core', 0);
    expect(off.played).toEqual([]);
    off.set(true);
    off.gate.play('core', 1);
    expect(off.played).toEqual(['core']);
  });
});
