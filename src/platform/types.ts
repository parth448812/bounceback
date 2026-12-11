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
/** A game cue or the startup chime (GDD §14). */
export type CueId = SfxId | 'startup';
export type SoundPackId = 'glass' | 'wood' | 'paper' | 'retro';
export type TrackId =
  | 'orbit'
  | 'pulse'
  | 'glowup'
  | 'lavalamp'
  | 'bayou'
  | 'corner'
  | 'summer'
  | 'neon'
  | 'sunset'
  | 'island'
  | 'rooftop';

/** What music should play (GDD §14): no track = silence. */
export interface MusicState {
  track: TrackId | null;
  /** 1 while in danger (Pulse builds). */
  intensity: 0 | 1;
  /** Paused: the track plays at a third. */
  duck: boolean;
}
export interface Audio {
  unlock(): Promise<void>;
  /** `semitones` shift the cue's pitched notes (musical hits). */
  play(id: CueId, semitones?: number): void;
  /** Sound effects on/off. */
  setEnabled(on: boolean): void;
  setPack(id: SoundPackId): void;
  setMusic(m: MusicState): void;
  /** 0..1 each. */
  setVolumes(sfx: number, music: number): void;
  /** The playing track's beat grid (MUS-09), or null with no music to follow. */
  beatClock(): BeatClock | null;
}
/** A music track's beat grid: beat n sounds at `origin + n × 60000 / bpm` (performance.now() ms). */
export interface BeatClock {
  bpm: number;
  origin: number;
}
/** Whether another app is playing audio (GDD §14): our music skips itself meanwhile. */
export interface AudioFocus {
  otherAudioPlaying(): Promise<boolean>;
  onChange(cb: (playing: boolean) => void): void;
}
export interface Lifecycle {
  onBackground(cb: () => void): void;
  onForeground(cb: () => void): void;
}
export interface Clock {
  /** Monotonic milliseconds, for timers and frames. */
  now(): number;
  /** Wall-clock milliseconds (`Date.now()`), for save timestamps (SAV-25). */
  wallNow(): number;
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(h: unknown): void;
}
/**
 * Opt-in rewarded ads (GDD §13, ADR 0009): nothing plays unless the player taps a "Watch an ad"
 * button. `showRewarded` resolves true only when the ad was watched to the end.
 */
export interface Ads {
  available(): boolean;
  showRewarded(): Promise<boolean>;
}
/** In-app purchase products (GDD §13, ADR 0010). */
export type StoreProductId = 'coins.500' | 'coins.1500' | 'coins.3500' | 'coins.8000' | 'supporter';
export const STORE_PRODUCTS: readonly StoreProductId[] = [
  'coins.500',
  'coins.1500',
  'coins.3500',
  'coins.8000',
  'supporter',
];
export const isStoreProduct = (id: string): id is StoreProductId =>
  (STORE_PRODUCTS as readonly string[]).includes(id);
export type BuyResult = 'purchased' | 'cancelled' | 'pending' | 'failed';
/** A StoreKit-verified transaction; `finish()` only after the save holds what it gave. */
export interface StorePurchase {
  productId: StoreProductId;
  transactionId: string;
  finish(): Promise<void>;
}
/** In-app purchases, StoreKit 2 on device (Tech Spec §7.6, ADR 0010). */
export interface Store {
  available(): boolean;
  products(): Promise<{ id: StoreProductId; displayPrice: string }[]>;
  buy(id: StoreProductId): Promise<BuyResult>;
  /** Verified transactions, including ones left unfinished last session. */
  onPurchase(cb: (p: StorePurchase) => void): void;
  /** Refunded or revoked transactions (RULE-META-18). */
  onRevoke(cb: (r: { productId: StoreProductId; transactionId: string }) => void): void;
  /** Non-consumables owned now (Supporter). */
  entitlements(): Promise<StoreProductId[]>;
  restore(): Promise<StoreProductId[]>;
  /** Apple's offer-code sheet; redeemed products arrive through onPurchase. */
  redeemCode(): Promise<void>;
}

export type GcBoardId =
  'bb.endless.easy' | 'bb.endless.medium' | 'bb.endless.hard' | 'bb.levels.stars';
export interface GcPlayer {
  alias: string;
}
/** Apple Game Center via GameKit (ADR 0012); never required to play. */
export interface GameCenter {
  /** False on web (unless ?testgc), Android and TV. */
  available(): boolean;
  /** Apple's own sign-in UI; null = declined, offline or restricted. */
  signIn(): Promise<GcPlayer | null>;
  onPlayer(cb: (p: GcPlayer | null) => void): void;
  submit(scores: { board: GcBoardId; value: number }[]): Promise<void>;
  report(progress: { id: string; percent: number }[]): Promise<void>;
  show(view: 'leaderboards' | 'achievements'): void;
}

/** What the dev/E2E `?testgc` Game Center was asked to do (`window.__bb.gc`, E2E-27). */
export interface TestGcLog {
  signIns: number;
  submitted: { board: GcBoardId; value: number }[][];
  reported: { id: string; percent: number }[][];
  shown: ('leaderboards' | 'achievements')[];
}

export interface Platform {
  storage: Storage;
  ads: Ads;
  /** In-app purchases (ADR 0010). */
  store: Store;
  /** Game Center (ADR 0012). */
  gameCenter: GameCenter;
  haptics: Haptics;
  audio: Audio;
  audioFocus: AudioFocus;
  lifecycle: Lifecycle;
  clock: Clock;
  isNative: boolean;
  formFactor: FormFactor;
  /** uint32 seed for a new Endless run. */
  randomSeed(): number;
}
