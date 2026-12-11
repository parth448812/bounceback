// Fake platform for unit tests (Test Plan §3: FakePlatform).
import type {
  BeatClock,
  Ads,
  Audio,
  AudioFocus,
  BuyResult,
  Clock,
  GameCenter,
  GcBoardId,
  GcPlayer,
  Haptics,
  Lifecycle,
  MusicState,
  Platform,
  SoundPackId,
  Storage,
  Store,
  StorePurchase,
  StoreProductId,
} from './types';
import { STORE_PRODUCTS } from './types';

export class FakeStorage implements Storage {
  readonly data = new Map<string, string>();
  readonly log: { op: 'get' | 'set' | 'remove'; key: string }[] = [];
  failReads = false;
  failWrites = false;
  get(k: string): Promise<string | null> {
    this.log.push({ op: 'get', key: k });
    if (this.failReads) return Promise.reject(new Error('read failed'));
    return Promise.resolve(this.data.get(k) ?? null);
  }
  set(k: string, v: string): Promise<void> {
    this.log.push({ op: 'set', key: k });
    if (this.failWrites) return Promise.reject(new Error('write failed'));
    this.data.set(k, v);
    return Promise.resolve();
  }
  remove(k: string): Promise<void> {
    this.log.push({ op: 'remove', key: k });
    this.data.delete(k);
    return Promise.resolve();
  }
  writesTo(k: string): number {
    return this.log.filter((l) => l.op === 'set' && l.key === k).length;
  }
}

export class FakeLifecycle implements Lifecycle {
  private bg: (() => void)[] = [];
  private fg: (() => void)[] = [];
  onBackground(cb: () => void): void {
    this.bg.push(cb);
  }
  onForeground(cb: () => void): void {
    this.fg.push(cb);
  }
  background(): void {
    for (const cb of this.bg) cb();
  }
  foreground(): void {
    for (const cb of this.fg) cb();
  }
}

export class FakeHaptics implements Haptics {
  readonly calls: string[] = [];
  impact(style: 'light' | 'medium'): void {
    this.calls.push(style);
  }
  warning(): void {
    this.calls.push('warning');
  }
}

export class FakeAudio implements Audio {
  enabled = false;
  readonly played: string[] = [];
  pack: SoundPackId = 'glass';
  music: MusicState = { track: null, intensity: 0, duck: false };
  volumes: [number, number] = [1, 1];
  unlock(): Promise<void> {
    return Promise.resolve();
  }
  play(id: string): void {
    if (this.enabled) this.played.push(id);
  }
  setEnabled(on: boolean): void {
    this.enabled = on;
  }
  setPack(id: SoundPackId): void {
    this.pack = id;
  }
  setMusic(m: MusicState): void {
    this.music = { ...m };
  }
  setVolumes(sfx: number, music: number): void {
    this.volumes = [sfx, music];
  }
  /** What `beatClock` returns (MUS-09); tests set it. */
  beat: BeatClock | null = null;
  beatClock(): BeatClock | null {
    return this.beat;
  }
}

/** No other app's audio unless a test says so. */
export class FakeAudioFocus implements AudioFocus {
  playing = false;
  private readonly listeners: ((p: boolean) => void)[] = [];
  otherAudioPlaying(): Promise<boolean> {
    return Promise.resolve(this.playing);
  }
  onChange(cb: (playing: boolean) => void): void {
    this.listeners.push(cb);
  }
  set(p: boolean): void {
    this.playing = p;
    for (const cb of this.listeners) cb(p);
  }
}

/** No ad network in the shipping app yet (ADR 0009); also the default in tests. */
export const NO_ADS: Ads = {
  available: () => false,
  showRewarded: () => Promise.resolve(false),
};

export class FakeAds implements Ads {
  ready = false;
  /** What the next ad reports: watched to the end (true) or closed early (false). */
  nextResult = true;
  shown = 0;
  available(): boolean {
    return this.ready;
  }
  showRewarded(): Promise<boolean> {
    if (!this.ready) return Promise.resolve(false);
    this.shown++;
    return Promise.resolve(this.nextResult);
  }
}

/** Scripted store (IAP tests): `buy` emits a purchase when `nextResult` is 'purchased'. */
export class FakeStore implements Store {
  ready = true;
  nextResult: BuyResult = 'purchased';
  /** Non-consumables the store reports as owned. */
  owned: StoreProductId[] = [];
  readonly finished: string[] = [];
  redeemed = 0;
  private purchaseCbs: ((p: StorePurchase) => void)[] = [];
  private revokeCbs: ((r: { productId: StoreProductId; transactionId: string }) => void)[] = [];
  private nextTx = 1;
  available(): boolean {
    return this.ready;
  }
  products(): Promise<{ id: StoreProductId; displayPrice: string }[]> {
    const prices = ['$0.99', '$2.99', '$4.99', '$9.99', '$2.99'];
    return Promise.resolve(
      this.ready ? STORE_PRODUCTS.map((id, i) => ({ id, displayPrice: prices[i] ?? '' })) : [],
    );
  }
  buy(id: StoreProductId): Promise<BuyResult> {
    if (!this.ready) return Promise.resolve('failed');
    if (this.nextResult === 'purchased') this.emitPurchase(id, `fake-${this.nextTx++}`);
    return Promise.resolve(this.nextResult);
  }
  onPurchase(cb: (p: StorePurchase) => void): void {
    this.purchaseCbs.push(cb);
  }
  onRevoke(cb: (r: { productId: StoreProductId; transactionId: string }) => void): void {
    this.revokeCbs.push(cb);
  }
  entitlements(): Promise<StoreProductId[]> {
    return Promise.resolve([...this.owned]);
  }
  restore(): Promise<StoreProductId[]> {
    return this.entitlements();
  }
  redeemCode(): Promise<void> {
    this.redeemed++;
    return Promise.resolve();
  }
  /** Deliver a verified transaction; `onFinish` runs when the app finishes it. */
  emitPurchase(productId: StoreProductId, transactionId: string, onFinish?: () => void): void {
    const p: StorePurchase = {
      productId,
      transactionId,
      finish: () => {
        this.finished.push(transactionId);
        onFinish?.();
        return Promise.resolve();
      },
    };
    for (const cb of this.purchaseCbs) cb(p);
  }
  emitRevoke(productId: StoreProductId, transactionId: string): void {
    for (const cb of this.revokeCbs) cb({ productId, transactionId });
  }
}

/** Scripted Game Center (GC tests): records every call. */
export class FakeGameCenter implements GameCenter {
  ready = true;
  /** Who `signIn` signs in (null = declined). */
  player: GcPlayer | null = { alias: 'Tester' };
  readonly submitted: { board: GcBoardId; value: number }[][] = [];
  readonly reported: { id: string; percent: number }[][] = [];
  readonly shown: string[] = [];
  signIns = 0;
  private cbs: ((p: GcPlayer | null) => void)[] = [];
  available(): boolean {
    return this.ready;
  }
  signIn(): Promise<GcPlayer | null> {
    this.signIns++;
    const p = this.ready ? this.player : null;
    for (const cb of this.cbs) cb(p);
    return Promise.resolve(p);
  }
  onPlayer(cb: (p: GcPlayer | null) => void): void {
    this.cbs.push(cb);
  }
  submit(scores: { board: GcBoardId; value: number }[]): Promise<void> {
    this.submitted.push(scores);
    return Promise.resolve();
  }
  report(progress: { id: string; percent: number }[]): Promise<void> {
    this.reported.push(progress);
    return Promise.resolve();
  }
  show(view: 'leaderboards' | 'achievements'): void {
    this.shown.push(view);
  }
  /** Sign the player out (or in) from outside the app, as iOS Settings would. */
  setPlayer(p: GcPlayer | null): void {
    this.player = p;
    for (const cb of this.cbs) cb(p);
  }
}

export interface FakePlatform extends Platform {
  ads: FakeAds;
  storage: FakeStorage;
  lifecycle: FakeLifecycle;
  haptics: FakeHaptics;
  audio: FakeAudio;
  audioFocus: FakeAudioFocus;
  store: FakeStore;
  gameCenter: FakeGameCenter;
}

export function createFakePlatform(o: { clock: Clock; seed?: number }): FakePlatform {
  return {
    storage: new FakeStorage(),
    ads: new FakeAds(),
    store: new FakeStore(),
    gameCenter: new FakeGameCenter(),
    lifecycle: new FakeLifecycle(),
    haptics: new FakeHaptics(),
    audio: new FakeAudio(),
    audioFocus: new FakeAudioFocus(),
    clock: o.clock,
    isNative: false,
    formFactor: 'phone',
    randomSeed: () => (o.seed ?? 1) >>> 0,
  };
}
