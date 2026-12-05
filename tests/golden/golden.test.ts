import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { replay, type GoldenReplay } from '../support/index';

function load(name: string): GoldenReplay {
  return JSON.parse(readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')) as GoldenReplay;
}

describe('golden replays (Test Plan §4.16)', () => {
  it('GLD-01 endless seed 1, 50 scripted aims, no pieces → recorded per-turn hashes', () => {
    const g = load('gld-01.json');
    expect(g.id).toBe('GLD-01');
    expect(g.seed).toBe(1);
    expect(g.aims).toHaveLength(50);
    const got = replay(g);
    expect(got.hashes).toEqual(g.hashes);
    expect(got.final).toEqual(g.final);
  });
});
