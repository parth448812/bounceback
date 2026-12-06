// Platform adapter interfaces (Tech Spec §7.6). Implementations: native (Capacitor), web (dev
// server + Playwright only), fake (unit tests).

export type FormFactor = 'phone' | 'tv';
export type SfxId =
  | 'hit'
  | 'pop'
  | 'boing'
  | 'ring'
  | 'coin'
  | 'laser'
  | 'boom'
  | 'boost'
  | 'split'
  | 'portal'
  | 'core'
  | 'ability';

export interface Storage {
  get(k: string): Promise<string | null>;
  set(k: string, v: string): Promise<void>;
  remove(k: string): Promise<void>;
}
export interface Haptics {
  impact(style: 'light' | 'medium'): void;
  /** Notification-style warning (danger at turn start). */
  warning(): void;
}
export interface Audio {
  unlock(): Promise<void>;
  play(id: SfxId): void;
  setEnabled(on: boolean): void;
}
export interface Lifecycle {
  onBackground(cb: () => void): void;
  onForeground(cb: () => void): void;
}
export interface Clock {
  now(): number;
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(h: unknown): void;
}
export interface Platform {
  storage: Storage;
  haptics: Haptics;
  audio: Audio;
  lifecycle: Lifecycle;
  clock: Clock;
  isNative: boolean;
  formFactor: FormFactor;
  /** uint32 seed for a new Endless run. */
  randomSeed(): number;
}
