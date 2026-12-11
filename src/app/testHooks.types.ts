// Shape of window.__bb (E2E builds only). Types only: nothing here reaches a bundle.
import type { Placement } from '../core/index';
import type { TestGcLog } from '../platform/types';

export interface TestState {
  screen: string;
  hash: string | null;
  savedHash: string | null;
  turn: number | null;
  phase: string | null;
  turnTick: number | null;
  queue: string[];
  tentative: Placement | null;
  pieces: { type: string; row: number; col: number }[];
  placing: string | null;
  /** Aim guide points in world units (null when hidden). */
  guide: { x: number; y: number }[] | null;
}

declare global {
  interface Window {
    __bb?: {
      ready: true;
      state(): TestState;
      setSeed(seed: number): void;
      place(p: Placement): boolean;
      fireAt(aimIndex: number): boolean;
      fastForward(): void;
      cellCenter(row: number, col: number): { x: number; y: number };
      saved(): Promise<string | null>;
      /** Add coins to the save (E2E-14/15). */
      grantCoins(n: number): void;
      /** PRF-01's tick median in this browser's JS engine, in ms (E2E-24, QA-T5-06). */
      perfTickMs(): number;
      /** The `?testgc` Game Center's recorded calls (E2E-27); absent without `?testgc`. */
      gc?: TestGcLog | undefined;
    };
  }
}

export {};
