// Event → haptic + SFX map (GDD §11, Tech Spec §7.5). Returns shared constants: no allocation.
import type { GameEvent } from '../core/index';
import type { SfxId } from '../platform/types';

export interface Feedback {
  readonly haptic: 'light' | 'medium' | null;
  readonly sfx: SfxId | null;
}

const f = (haptic: Feedback['haptic'], sfx: SfxId | null): Feedback =>
  Object.freeze({ haptic, sfx });
const NONE = f(null, null);
const HIT = f(null, 'hit');
const POP = f('light', 'pop');
const BOING = f(null, 'boing');
const RING = f('light', 'ring');
const COIN = f('light', 'coin');
const LASER = f('medium', 'laser');
const BOOM = f('medium', 'boom');
const BOOST = f('light', 'boost');
const SPLIT = f(null, 'split');
const PORTAL = f(null, 'portal');
const CORE = f('medium', 'core');
const ABILITY = f('medium', 'ability');

export function feedbackFor(e: GameEvent): Feedback {
  switch (e.t) {
    case 'blockHit':
      return HIT;
    case 'ballBounced':
      return e.surface === 'bumper' ? BOING : NONE;
    case 'blockDestroyed':
      return POP;
    case 'pickupCollected':
      return e.type === 'ring' ? RING : e.type === 'coin' ? COIN : NONE;
    case 'laserFired':
      return LASER;
    case 'bombExploded':
      return BOOM;
    case 'boosted':
      return BOOST;
    case 'bonusBallSpawned':
      return SPLIT;
    case 'portalTravel':
      return PORTAL;
    case 'coreSunk':
      return CORE;
    case 'abilityActivated':
    case 'revived':
      return ABILITY;
    case 'splitGain':
      return RING;
    default:
      return NONE;
  }
}
