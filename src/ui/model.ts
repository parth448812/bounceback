// What the UI needs from the app (implemented in app/; ui never imports app, render, or input).
import type { PieceType } from '../core/index';
import type { Settings } from '../meta/save';

export type ScreenId =
  'BOOT' | 'HOME' | 'LEVEL_MAP' | 'PRE_RUN' | 'GAME' | 'PAUSED' | 'RESULTS' | 'SHOP' | 'SETTINGS';

export interface UiView {
  screen: ScreenId;
  hasActiveRun: boolean;
  best: number;
  runs: number;
  coins: number;
  settings: Settings;
  results: { score: number; best: number; newBest: boolean } | null;
  toast: string | null;
  version: string;
}

export interface HudView {
  turn: number;
  balls: number;
  resolving: boolean;
  canRecall: boolean;
  turbo: boolean;
  queue: readonly PieceType[];
  placing: boolean;
}

export interface UiActions {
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
}

export interface UiModel {
  view: () => UiView;
  hud: () => HudView | null;
  subscribe: (fn: () => void) => () => void;
  actions: UiActions;
}
