import { describe, expect, it } from 'vitest';
import type { GameEvent } from './index';
import { EventBuffer } from './events';

function drain(b: EventBuffer): GameEvent[] {
  const out: GameEvent[] = [];
  b.drain(out);
  return out.map((e) => ({ ...e }));
}

describe('event buffer (Tech Spec §2.3)', () => {
  it('EVT-01 keeps emission order and drains to empty', () => {
    const b = new EventBuffer(8);
    b.ballLaunched(1);
    b.ballBounced(1, 'wall', 12, 500, -1);
    b.ballBounced(1, 'block', 50, 60, 7);
    expect(drain(b)).toEqual([
      { t: 'ballLaunched', ballId: 1 },
      { t: 'ballBounced', ballId: 1, surface: 'wall', x: 12, y: 500 },
      { t: 'ballBounced', ballId: 1, surface: 'block', x: 50, y: 60, entityId: 7 },
    ]);
    expect(drain(b)).toEqual([]);
  });

  it('EVT-01 on overflow drops cosmetic events first and never drops gameplay events', () => {
    const b = new EventBuffer(3);
    b.ballBounced(1, 'wall', 0, 0, -1);
    b.blockHit(5, 2, 'ball');
    b.ballLaunched(2);
    // Full: a new cosmetic event is dropped.
    b.ballBounced(2, 'ceiling', 0, 0, -1);
    // Full: a gameplay event evicts the oldest cosmetic one.
    b.ballLanded(2, 300, true);
    expect(drain(b).map((e) => e.t)).toEqual(['blockHit', 'ballLaunched', 'ballLanded']);

    // Gameplay events are never dropped while a cosmetic one can go instead (EVT-02: full of
    // gameplay events, the oldest one goes).
    const g = new EventBuffer(3);
    g.ballBounced(1, 'wall', 0, 0, -1);
    g.ballLaunched(1);
    g.ballLaunched(2);
    g.ballLaunched(3);
    expect(drain(g).map((e) => (e.t === 'ballLaunched' ? e.ballId : 0))).toEqual([1, 2, 3]);
  });

  it('EVT-01 recycles event objects across drains', () => {
    const b = new EventBuffer(4);
    b.ballLaunched(1);
    const first: GameEvent[] = [];
    b.drain(first);
    b.ballLaunched(2);
    const second: GameEvent[] = [];
    expect(b.drain(second)).toBe(1);
    expect(second[0]).toBe(first[0]);
  });

  it('EVT-01 emits every M1 event shape', () => {
    const b = new EventBuffer(32);
    b.blockDestroyed(3, 2, 1, 'square', 'ball');
    b.pickupCollected(4, 'ring', false);
    b.turnEnded(1, true);
    b.rowsAdvanced();
    b.rowSpawned(2);
    b.lost(9, 'crushed');
    expect(drain(b)).toEqual([
      { t: 'blockDestroyed', blockId: 3, row: 2, col: 1, type: 'square', cause: 'ball' },
      { t: 'pickupCollected', pickupId: 4, type: 'ring', auto: false },
      { t: 'turnEnded', turn: 1, recalled: true },
      { t: 'rowsAdvanced' },
      { t: 'rowSpawned', turn: 2 },
      { t: 'lost', turn: 9, reason: 'crushed' },
    ]);
  });

  it('EVT-02 an undrained buffer stays at capacity: the oldest gameplay event goes, in O(1)', () => {
    const b = new EventBuffer(3);
    b.ballLaunched(1);
    b.ballLaunched(2);
    b.ballLaunched(3);
    b.ballLaunched(4);
    b.ballBounced(4, 'wall', 0, 0, -1); // full of gameplay events: a cosmetic one is dropped
    b.ballLaunched(5);
    expect(drain(b).map((e) => (e.t === 'ballLaunched' ? e.ballId : 0))).toEqual([3, 4, 5]);
    expect(b.dropped).toBe(3);

    // Nobody drains (headless tools): the buffer never grows past its capacity and stays fast.
    const big = new EventBuffer(4096);
    const t0 = Date.now();
    for (let i = 0; i < 200_000; i++) big.ballLaunched(i);
    expect(Date.now() - t0).toBeLessThan(2000);
    const out: GameEvent[] = [];
    expect(big.drain(out)).toBe(4096);
    expect(out[0]).toEqual({ t: 'ballLaunched', ballId: 200_000 - 4096 });
    expect(out[4095]).toEqual({ t: 'ballLaunched', ballId: 199_999 });
  });
});
