// Fake platform for unit tests (Test Plan §3: FakePlatform).
import type { Audio, Clock, Haptics, Lifecycle, Platform, Storage } from './types';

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
  unlock(): Promise<void> {
    return Promise.resolve();
  }
  play(id: string): void {
    if (this.enabled) this.played.push(id);
  }
  setEnabled(on: boolean): void {
    this.enabled = on;
  }
}

export interface FakePlatform extends Platform {
  storage: FakeStorage;
  lifecycle: FakeLifecycle;
  haptics: FakeHaptics;
  audio: FakeAudio;
}

export function createFakePlatform(o: { clock: Clock; seed?: number }): FakePlatform {
  return {
    storage: new FakeStorage(),
    lifecycle: new FakeLifecycle(),
    haptics: new FakeHaptics(),
    audio: new FakeAudio(),
    clock: o.clock,
    isNative: false,
    formFactor: 'phone',
    randomSeed: () => (o.seed ?? 1) >>> 0,
  };
}
