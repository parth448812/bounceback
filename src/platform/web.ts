// Web adapters: Vite dev server (phone over LAN) and Playwright only. Never deployed (ADR 0007).
import type { Ads, Clock, FormFactor, Lifecycle, Platform, Storage } from './types';
import { WebAudioEngine, browserAudioContext } from './webAudio';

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
  wallNow: () => Date.now(),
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

/**
 * Dev/E2E stand-in for a rewarded ad (ADR 0009): only with `?testads` in the URL. A full-screen
 * card counts down 3 s; Close before the end reports false.
 */
export const testAds: Ads = {
  available: () => new URLSearchParams(location.search).has('testads'),
  showRewarded: () =>
    new Promise<boolean>((done) => {
      const el = document.createElement('div');
      el.className = 'test-ad';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', 'Test ad');
      el.innerHTML = '<p>Test ad</p><b>3</b><button type="button">Close</button>';
      document.body.appendChild(el);
      let left = 3;
      const finish = (ok: boolean) => {
        window.clearInterval(timer);
        el.remove();
        done(ok);
      };
      const timer = window.setInterval(() => {
        left--;
        const b = el.querySelector('b');
        if (b) b.textContent = String(left);
        if (left <= 0) finish(true);
      }, 1000);
      const close = el.querySelector('button');
      if (close)
        close.onclick = () => {
          finish(false);
        };
    }),
};

export function createWebPlatform(formFactor: FormFactor): Platform {
  const audio = new WebAudioEngine(browserAudioContext, browserClock);
  const lifecycle = new WebLifecycle();
  lifecycle.onBackground(() => void audio.suspend());
  lifecycle.onForeground(() => void audio.resume());
  return {
    storage: new LocalStorage(),
    ads: testAds,
    haptics: { impact: () => undefined, warning: () => undefined },
    audio,
    // The dev/test web build never sees other apps' audio.
    audioFocus: { otherAudioPlaying: () => Promise.resolve(false), onChange: () => undefined },
    lifecycle,
    clock: browserClock,
    isNative: false,
    formFactor,
    randomSeed,
  };
}
