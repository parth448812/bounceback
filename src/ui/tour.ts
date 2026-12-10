// First-time tours (GDD §10.1): the steps and the game coach's auto-advance rule.

export interface TourStep {
  /** CSS selector of the thing to spotlight. */
  target: string;
  title: string;
  text: string;
  /** Moves on by itself (no Next button). */
  auto?: boolean;
  /** Ghost-finger animation to show (none under Reduced motion). */
  hand?: 'drag-piece' | 'aim';
}

export const HOME_TOUR: readonly TourStep[] = [
  {
    target: '.core-button',
    title: 'Welcome to Bounceback',
    text: 'Tap the Core to play Endless. Break blocks before they reach the bottom.',
  },
  {
    target: '[data-tour="levels"]',
    title: 'Levels',
    text: '500 puzzle levels. Sink the ball into the hidden Core.',
  },
  {
    target: '[data-tour="shop"]',
    title: 'Shop',
    text: 'Spend coins on balls, trails and themes.',
  },
  {
    target: '[data-tour="settings"]',
    title: 'Settings',
    text: 'Sound, haptics, themes and your save live here.',
  },
];

export const GAME_TOUR: readonly TourStep[] = [
  {
    target: '[data-testid="tray-active"]',
    title: 'Place a piece',
    text: 'Drag your piece onto the board. It changes how the balls bounce.',
    auto: true,
    hand: 'drag-piece',
  },
  {
    target: '[data-tour="board"]',
    title: 'Aim and fire',
    text: 'Drag on the board to aim, then let go to fire.',
    auto: true,
    hand: 'aim',
  },
  {
    target: '.ability-btn',
    title: 'Your ability',
    text: 'Hits charge your ability. Tap it when the ring is full, or buy a charge with coins.',
  },
];

/** TOUR-02: the game coach moves on once a piece is down, then once the balls are fired. */
export function gameTourStep(step: number, hud: { placed: boolean; resolving: boolean }): number {
  if (step === 0 && (hud.placed || hud.resolving)) return 1;
  if (step === 1 && hud.resolving) return 2;
  return step;
}
