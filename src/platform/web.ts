// Web adapters: Vite dev server (phone over LAN) and Playwright only. Never deployed (ADR 0007).
import type {
  Ads,
  Clock,
  FormFactor,
  GameCenter,
  GcPlayer,
  Lifecycle,
  Platform,
  Storage,
  Store,
  StoreProductId,
  StorePurchase,
  TestGcLog,
} from './types';
import { STORE_PRODUCTS } from './types';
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

/** A store that sells nothing ("Store unavailable"): Android, TV, and iOS until StoreKit is wired. */
export const noStore: Store = {
  available: () => false,
  products: () => Promise.resolve([]),
  buy: () => Promise.resolve('failed'),
  onPurchase: () => undefined,
  onRevoke: () => undefined,
  entitlements: () => Promise.resolve([]),
  restore: () => Promise.resolve([]),
  redeemCode: () => Promise.resolve(),
};

/** No Game Center: no trophy button or Settings row shows (ADR 0012). */
export const noGameCenter: GameCenter = {
  available: () => false,
  signIn: () => Promise.resolve(null),
  onPlayer: () => undefined,
  submit: () => Promise.resolve(),
  report: () => Promise.resolve(),
  show: () => undefined,
};

export interface TestGameCenter extends GameCenter {
  readonly log: TestGcLog;
  /** Sign the fake player out (null) or in, as the Settings app would. */
  setPlayer(p: GcPlayer | null): void;
}

/**
 * Dev/E2E Game Center (Tech Spec §7.6, GC-09): only with `?testgc` in a dev or E2E build. The
 * fake player "Tester" is signed in at once (`?testgc=out`: declined, signed out); every call
 * is recorded in `log`.
 */
export function createTestGameCenter(signedIn = true): TestGameCenter {
  const cbs: ((p: GcPlayer | null) => void)[] = [];
  let player: GcPlayer | null = signedIn ? { alias: 'Tester' } : null;
  const log: TestGcLog = { signIns: 0, submitted: [], reported: [], shown: [] };
  const emit = () => {
    for (const cb of cbs) cb(player);
  };
  return {
    log,
    available: () => true,
    signIn: () => {
      log.signIns++;
      emit();
      return Promise.resolve(player);
    },
    onPlayer: (cb) => {
      cbs.push(cb);
    },
    submit: (scores) => {
      log.submitted.push(scores);
      return Promise.resolve();
    },
    report: (progress) => {
      log.reported.push(progress);
      return Promise.resolve();
    },
    show: (view) => {
      log.shown.push(view);
    },
    setPlayer: (p) => {
      player = p;
      emit();
    },
  };
}

/** The web Game Center for a URL query: the test one only for `?testgc` in dev/E2E builds. */
export function gameCenterFor(search: string, testBuild: boolean): GameCenter {
  const q = new URLSearchParams(search);
  if (!testBuild || !q.has('testgc')) return noGameCenter;
  const gc = createTestGameCenter(q.get('testgc') !== 'out');
  testGc = gc;
  return gc;
}

let testGc: TestGameCenter | null = null;

/** The `?testgc` Game Center's log, if this page made one (E2E test hooks). */
export function testGameCenterLog(): TestGcLog | undefined {
  return testGc?.log;
}

const TEST_PRICES: Record<StoreProductId, string> = {
  'coins.500': '$0.99',
  'coins.1500': '$2.99',
  'coins.3500': '$4.99',
  'coins.8000': '$9.99',
  supporter: '$2.99',
};

/**
 * Dev/E2E store (Tech Spec §7.6): only with `?teststore` in the URL. Every Buy succeeds at once
 * with a new transaction id; Supporter, once bought, is an entitlement for this page load.
 */
export function createTestStore(): Store {
  const purchaseCbs: ((p: StorePurchase) => void)[] = [];
  const owned = new Set<StoreProductId>();
  let tx = 0;
  const emit = (productId: StoreProductId) => {
    const p: StorePurchase = {
      productId,
      transactionId: `test-${Date.now()}-${++tx}`,
      finish: () => Promise.resolve(),
    };
    if (productId === 'supporter') owned.add(productId);
    for (const cb of purchaseCbs) cb(p);
  };
  return {
    available: () => true,
    products: () =>
      Promise.resolve(STORE_PRODUCTS.map((id) => ({ id, displayPrice: TEST_PRICES[id] }))),
    buy: (id) => {
      emit(id);
      return Promise.resolve('purchased');
    },
    onPurchase: (cb) => {
      purchaseCbs.push(cb);
    },
    onRevoke: () => undefined,
    entitlements: () => Promise.resolve([...owned]),
    restore: () => Promise.resolve([...owned]),
    redeemCode: () => Promise.resolve(),
  };
}

export function createWebPlatform(formFactor: FormFactor): Platform {
  const audio = new WebAudioEngine(browserAudioContext, browserClock);
  const lifecycle = new WebLifecycle();
  lifecycle.onBackground(() => void audio.suspend());
  lifecycle.onForeground(() => void audio.resume());
  return {
    storage: new LocalStorage(),
    ads: testAds,
    store: new URLSearchParams(location.search).has('teststore') ? createTestStore() : noStore,
    gameCenter: gameCenterFor(
      location.search,
      import.meta.env.DEV || import.meta.env.VITE_TEST_HOOKS === '1',
    ),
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
