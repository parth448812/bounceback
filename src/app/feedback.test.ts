import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../core/index';
import { feedbackFor } from './feedback';
import { HapticGate } from './haptics';

const ev = (e: GameEvent) => feedbackFor(e);

describe('feedback map (GDD §11)', () => {
  it('HAP-02 events map to haptics and SFX (a bumper bounce boings); medium is throttled on its own', () => {
    expect(ev({ t: 'pickupCollected', pickupId: 1, type: 'ring', auto: false })).toEqual({
      haptic: 'light',
      sfx: 'ring',
    });
    expect(ev({ t: 'pickupCollected', pickupId: 1, type: 'coin', auto: false })).toEqual({
      haptic: 'light',
      sfx: 'coin',
    });
    expect(ev({ t: 'laserFired', pickupId: 1, type: 'laserH', row: 1, col: 1 })).toEqual({
      haptic: 'medium',
      sfx: 'laser',
    });
    expect(ev({ t: 'bombExploded', blockId: 1, row: 1, col: 1 })).toEqual({
      haptic: 'medium',
      sfx: 'boom',
    });
    expect(ev({ t: 'abilityActivated', id: 'shockwave' }).haptic).toBe('medium');
    expect(ev({ t: 'boosted', ballId: 0, damageBonus: 1 })).toEqual({
      haptic: 'light',
      sfx: 'boost',
    });
    expect(ev({ t: 'ballBounced', ballId: 0, surface: 'bumper', x: 0, y: 0, entityId: 3 })).toEqual(
      { haptic: null, sfx: 'boing' },
    );
    expect(ev({ t: 'ballBounced', ballId: 0, surface: 'wall', x: 0, y: 0 }).sfx).toBeNull();
    expect(ev({ t: 'blockHit', blockId: 1, hpAfter: 2, by: 'ball' })).toEqual({
      haptic: null,
      sfx: 'hit',
    });
    expect(ev({ t: 'rowsAdvanced' })).toEqual({ haptic: null, sfx: null });

    const calls: string[] = [];
    const g = new HapticGate(
      { impact: (s) => calls.push(s), warning: () => calls.push('warning') },
      () => true,
    );
    g.play('medium', 0);
    g.play('medium', 50);
    g.play('light', 50);
    g.play('medium', 90);
    expect(calls).toEqual(['medium', 'light', 'medium']);
  });
});
