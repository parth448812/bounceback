import type { AbilityId } from '../core/index';

export const ABILITY_NAME: Readonly<Record<AbilityId, string>> = {
  powerShot: 'Power Shot',
  shockwave: 'Shockwave',
  pierce: 'Pierce',
};

/** What the ability does, as the in-game callout says it (GDD §8, RULE-ABL-06, UI-42). */
export const ABILITY_BLURB: Readonly<Record<AbilityId, string>> = {
  powerShot: '×3 damage next shot',
  shockwave: 'clears the 2 lowest rows',
  pierce: 'next shot pierces blocks',
};
