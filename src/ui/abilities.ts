import type { AbilityId } from '../core/index';

export const ABILITY_NAME: Readonly<Record<AbilityId, string>> = {
  powerShot: 'Power Shot',
  shockwave: 'Shockwave',
  pierce: 'Pierce',
};

export const ABILITY_BLURB: Readonly<Record<AbilityId, string>> = {
  powerShot: 'Next shot: +1 damage per hit',
  shockwave: 'Clears the lowest row of blocks, Steel too',
  pierce: 'Next shot passes through blocks',
};
