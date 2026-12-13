// What the UI needs from the app (implemented in app/; ui never imports app, render, or input).
import type { AbilityId, Difficulty, PieceType } from '../core/index';
import type { LoseReason } from '../core/index';
import type { ImportError } from '../meta/exportCode';
import type { Settings } from '../meta/save';

export type ScreenId =
  'BOOT' | 'HOME' | 'LEVEL_MAP' | 'GAME' | 'PAUSED' | 'RESULTS' | 'SHOP' | 'SETTINGS';

export interface UiView {
  screen: ScreenId;
  hasActiveRun: boolean;
  best: number;
  runs: number;
  coins: number;
  settings: Settings;
  cosmetics: { owned: readonly string[]; equipped: { ball: string; trail: string } };
  results: { score: number; best: number; newBest: boolean; coins: number } | null;
  levelResults: {
    level: number;
    title: string;
    won: boolean;
    stars: 0 | 1 | 2 | 3;
    turns: number;
    coins: number;
    reason: LoseReason | null;
    hasNext: boolean;
    unlocked: string | null;
  } | null;
  levelMap: { levels: { id: number; title: string; stars: 0 | 1 | 2 | 3; unlocked: boolean }[] };
  toast: string | null;
  version: string;
  abilities: AbilityId[];
  lastAbility: AbilityId;
  /** First-time tour to show now (GDD §10.1). */
  tour: 'home' | 'game' | null;
  /** Endless results: continuing costs `price` coins (RULE-END-06); null = no continue. */
  continueOffer: { price: number; adAvailable: boolean } | null;
  /** A paid rewind of the last shot (RULE-TURN-08): on the lose screens too; null = none. */
  rewindOffer?: { price: number; turn: number } | null;
  /** A rewarded ad can be shown (ADR 0009). */
  adAvailable: boolean;
  /** The Daily reward card to show over Home (RULE-META-10), or null. */
  daily?: { day: number; coins: number; freeAbility: boolean } | null;
  /** Shop › Coins (RULE-META-07..09). */
  store?: { available: boolean; supporter: boolean; products: { id: string; price: string }[] };
  /** Game Center (GDD §13 RULE-META-12): available here, and the signed-in nickname or null. */
  gameCenter?: GameCenterView;
}

/** Game Center as the UI sees it (GC-05). */
export interface GameCenterView {
  available: boolean;
  alias: string | null;
}

export interface HudView {
  turn: number;
  balls: number;
  /** Coins collected this run. */
  coins: number;
  resolving: boolean;
  canRecall: boolean;
  turbo: boolean;
  queue: readonly PieceType[];
  placing: boolean;
  /** A portal entry is down; the next cell chosen is its exit. */
  portalExit: boolean;
  /** A tentative piece is on the board this turn (the game coach moves on, TOUR-02). */
  placed: boolean;
  ability: { id: AbilityId; charge: number; cap: number; armed: boolean };
  /** Something lethal is in row 10: the next advance loses (GDD §11 danger warning). */
  danger: boolean;
  /** Level id in a level run; null in Endless. */
  level: number | null;
  /** Price to buy the ability now with coins, or null when it can't be bought (RULE-ABL-05). */
  abilityPrice?: number | null;
  /** The player's coin balance (for the buy button). */
  wallet?: number;
  /** Turn 1 before the first shot with several abilities unlocked: the swap tag shows. */
  canSwapAbility?: boolean;
  /** The buy chip spends a stored free power-up (DLY-03). */
  freeAbility?: boolean;
  /** The current aim in degrees (90 = straight up), or null with no aim (fine-aim readout). */
  aimDeg?: number | null;
  /** A paid rewind of the last shot on offer now (RULE-TURN-08), or null. */
  rewind?: { price: number; turn: number } | null;
  /** After a rewind: the angle of the shot taken back (ghost path label), else null. */
  lastShotDeg?: number | null;
}

export interface UiActions {
  /** A flick or tap on Home's orbits (GDD §10.1): a light haptic. */
  orbitTouch?: () => void;
  endless: () => void;
  resume: () => void;
  openSettings: () => void;
  closeSettings: () => void;
  pause: () => void;
  resumeGame: () => void;
  restart: () => void;
  quit: () => void;
  playAgain: () => void;
  home: () => void;
  updateSettings: (patch: Partial<Settings>) => void;
  turbo: () => void;
  recall: () => void;
  ability: () => void;
  /** Turn 1 swap tag: restart the run with the next unlocked ability (RULE-ABL-01). */
  swapAbility: () => void;
  openLevels: () => void;
  levelsBack: () => void;
  playLevel: (id: number) => void;
  nextLevel: () => void;
  retryLevel: () => void;
  toMap: () => void;
  openShop: () => void;
  closeShop: () => void;
  buy: (id: string) => void;
  equip: (id: string) => void;
  exportCode: () => string;
  importCode: (code: string) => ImportError | null;
  resetProgress: () => void;
  finishTour: (which: 'home' | 'game') => void;
  fire: () => void;
  buyAbility: () => void;
  /** Pay to take back the last shot (RULE-TURN-08), in game or from a lose screen. */
  rewind?: () => void;
  continueRun: () => void;
  watchAd: () => void;
  setDifficulty: (d: Difficulty) => void;
  replayTour: () => void;
  /** Daily reward › Claim (RULE-META-10). */
  claimDaily?: () => void;
  /** Shop › Coins (RULE-META-07..09). */
  buyProduct?: (id: string) => void;
  restorePurchases?: () => void;
  redeemCode?: () => void;
  /** Home trophy button and Settings › Game Center rows: Apple's view (GC-05). */
  showGameCenter?: (view: 'leaderboards' | 'achievements') => void;
}

export interface UiModel {
  view: () => UiView;
  hud: () => HudView | null;
  subscribe: (fn: () => void) => () => void;
  actions: UiActions;
  /** The playing music's beat grid in performance.now() ms (MUS-09), for Home's beat. */
  beat?: () => { bpm: number; origin: number } | null;
}
