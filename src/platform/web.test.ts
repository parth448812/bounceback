// GC-09: the dev/E2E Game Center behind `?testgc` (Tech Spec §7.6, ADR 0012).
import { describe, expect, it } from 'vitest';
import { createTestGameCenter, gameCenterFor, noGameCenter } from './web';

describe('GC-09 web ?testgc Game Center', () => {
  it('GC-09 is available, signs a fake player in at once and records every call', async () => {
    const gc = createTestGameCenter();
    const seen: (string | null)[] = [];
    gc.onPlayer((p) => seen.push(p?.alias ?? null));
    expect(gc.available()).toBe(true);
    expect(await gc.signIn()).toEqual({ alias: 'Tester' });
    expect(seen).toEqual(['Tester']);
    await gc.submit([{ board: 'bb.endless.easy', value: 4 }]);
    await gc.report([{ id: 'bb.ach.levels.1', percent: 100 }]);
    gc.show('achievements');
    expect(gc.log).toEqual({
      signIns: 1,
      submitted: [[{ board: 'bb.endless.easy', value: 4 }]],
      reported: [[{ id: 'bb.ach.levels.1', percent: 100 }]],
      shown: ['achievements'],
    });
    gc.setPlayer(null);
    expect(seen).toEqual(['Tester', null]);
  });

  it('GC-09 only `?testgc` in a dev or E2E build turns it on', () => {
    expect(gameCenterFor('?testgc', true)).not.toBe(noGameCenter);
    expect(gameCenterFor('?testgc', true).available()).toBe(true);
    expect(gameCenterFor('', true)).toBe(noGameCenter);
    expect(gameCenterFor('?testgc', false)).toBe(noGameCenter);
  });

  it('GC-09 `?testgc=out` is available with no player (declined or signed out)', async () => {
    const gc = gameCenterFor('?testgc=out', true);
    expect(gc.available()).toBe(true);
    expect(await gc.signIn()).toBeNull();
  });
});
