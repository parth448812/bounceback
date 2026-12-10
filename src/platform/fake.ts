// Fake platform for unit tests (Test Plan §3: FakePlatform).
import type {
  Ads,
  Audio,
  AudioFocus,
  Clock,
  Haptics,
  Lifecycle,
  MusicState,
  Platform,
  SoundPackId,
  Storage,
} from './types';

export class FakeStorage implements Storage {
  readonly data = new Map<string, string>();
  readonly log: { op: 'get' | 'set' | 'remove'; key: string }[] = [];
  failReads = false;
  get(k: string): Promise<string | null> {
    this.log.push({ op: 'get', key: k });
    if (this.failReads) return Promise.reject(new Error('read failed'));
    return Promise.resolve(this.data.get(k) ?? null);
  }
  set(k: string, v: string): Promise<void> {
    this.log.push({ op: 'set', key: k });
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

export interface FakePlatform extends Platform {
  ads: FakeAds;
  storage: FakeStorage;
  lifecycle: FakeLifecycle;
  haptics: FakeHaptics;
  audio: FakeAudio;
  audioFocus: FakeAudioFocus;
}

export function createFakePlatform(o: { clock: Clock; seed?: number }): FakePlatform {
  return {
    storage: new FakeStorage(),
    ads: new FakeAds(),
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
