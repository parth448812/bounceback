// Web adapters: Vite dev server (phone over LAN) and Playwright only. Never deployed (ADR 0007).
import type { Clock, FormFactor, Lifecycle, Platform, Storage } from './types';
import { WebAudioSfx, browserAudioContext } from './webAudio';

class LocalStorage implements Storage {
  get(k: string): Promise<string | null> {
    try {
      return Promise.resolve(window.localStorage.getItem(k));
    } catch (e) {
      return Promise.reject(e instanceof Error ? e : new Error(String(e)));
    }
  }
  set(k: string, v: string): Promise<void> {
    try {
      window.localStorage.setItem(k, v);
      return Promise.resolve();
    } catch (e) {
      return Promise.reject(e instanceof Error ? e : new Error(String(e)));
    }
  }
  remove(k: string): Promise<void> {
    window.localStorage.removeItem(k);
    return Promise.resolve();
  }
}

class WebLifecycle implements Lifecycle {
  onBackground(cb: () => void): void {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') cb();
    });
    window.addEventListener('pagehide', cb);
  }
  onForeground(cb: () => void): void {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') cb();
    });
  }
}

export const browserClock: Clock = {
  now: () => performance.now(),
  setTimeout: (cb, ms) => window.setTimeout(cb, ms),
  clearTimeout: (h) => {
    window.clearTimeout(h as number);
  },
};

export function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return (a[0] ?? 1) >>> 0;
}

export function createWebPlatform(formFactor: FormFactor): Platform {
  const audio = new WebAudioSfx(browserAudioContext);
  const lifecycle = new WebLifecycle();
  lifecycle.onBackground(() => void audio.suspend());
  lifecycle.onForeground(() => void audio.resume());
  return {
    storage: new LocalStorage(),
    haptics: { impact: () => undefined, warning: () => undefined },
    audio,
    lifecycle,
    clock: browserClock,
    isNative: false,
    formFactor,
    randomSeed,
  };
}
