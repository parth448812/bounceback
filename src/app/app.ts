// App controller: screens (FSM), save, lifecycle, and the current game session.
import {
  ABILITY_CHARGE_PER_BALL,
  ENDLESS_DIFFICULTY,
  createRun,
  restoreRun,
  type AbilityId,
  type Difficulty,
  type AimPreview,
  type LoseReason,
  type RunSnapshot,
} from '../core/index';
import { LEVEL_COUNT, levelById, levelTitle } from '../content/levels/index';
import {
  AD_REWARD_COINS,
  abilityPrice,
  continuePrice,
  equip,
  purchase,
  recordEndless,
  rewindPrice,
  spend,
  type EquipError,
  type PurchaseError,
  ENDLESS_STAT_KEYS,
  ownedIds,
} from '../meta/economy';
import { DAILY_COINS, claimDaily, dailyState } from '../meta/daily';
import { decodeSave, encodeSave, importMerge, type ImportError } from '../meta/exportCode';
import { payAchievements } from '../meta/gameCenter';
import { PRODUCT_COINS, Purchases } from '../meta/purchases';
import { reconcileUnlocks, recordLevelWin } from '../meta/progression';
import { resetProgress, type RewindState, type SaveStore, type Settings } from '../meta/save';
import { ABILITY_NAME } from '../ui/abilities';
import type { Platform, StoreProductId } from '../platform/types';
import { Fsm, type Screen } from './fsm';
import { GameCenterSync, type GameCenterView } from './gameCenterSync';
import { GameSession, type SessionHooks } from './session';

export interface AppDeps {
  platform: Platform;
  store: SaveStore;
  dev: boolean;
  log: (msg: string) => void;
  /** The local calendar day, `YYYY-MM-DD` (rewarded-ad daily cap); default: from the wall clock. */
  today?: () => string;
}

/** Storage key of the rewarded-ad day count, `{ day, count }` (RULE-META-06, ADS-02). */
export const AD_KEY = 'bb.ads';
/** Rewarded ads that pay per local day (RULE-META-06). */
export const AD_DAILY_CAP = 5;

function localDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export interface EndlessResult {
  score: number;
  best: number;
  newBest: boolean;
  /** Coins earned by the run (RULE-META-03). */
  coins: number;
}

/** One node of the level map (GDD §10.1). */
export interface LevelNode {
  id: number;
  title: string;
  stars: 0 | 1 | 2 | 3;
  unlocked: boolean;
}

/** Level results (GDD §10.1): win with stars and coins, or the loss reason. */
export interface LevelResultView {
  level: number;
  title: string;
  won: boolean;
  stars: 0 | 1 | 2 | 3;
  turns: number;
  coins: number;
  reason: LoseReason | null;
  hasNext: boolean;
  /** "Shockwave unlocked!" and the like. */
  unlocked: string | null;
}

export interface AppView {
  screen: Screen;
  hasActiveRun: boolean;
  best: number;
  runs: number;
  coins: number;
  settings: Settings;
  cosmetics: { owned: readonly string[]; equipped: { ball: string; trail: string } };
  results: EndlessResult | null;
  levelResults: LevelResultView | null;
  levelMap: { levels: LevelNode[] };
  /** The level being played (null in Endless or outside a run). */
  level: number | null;
  toast: string | null;
  /** Unlocked abilities and the one runs start with (the last used, RULE-ABL-01). */
  abilities: AbilityId[];
  lastAbility: AbilityId;
  /** Turn 1, before the first shot: the run's ability can still be swapped (RULE-ABL-01). */
  canSwapAbility: boolean;
  /** The first-time tour to show now (GDD §10.1), if any. */
  tour: 'home' | 'game' | null;
  /** The run just ended and its finale (GDD §11) plays before the results. */
  finale: 'won' | 'lost' | null;
  /** Endless results: what continuing costs (RULE-END-06); null when it can't be continued. */
  continueOffer: { price: number; adAvailable: boolean } | null;
  /** A paid rewind of the last shot on offer now (RULE-TURN-08): its price and the turn it goes back to. */
  rewindOffer: RewindOffer | null;
  /** A rewarded ad can be shown now (ADR 0009). */
  adAvailable: boolean;
  /** The Daily reward card to show on Home now (RULE-META-10), or null. */
  daily: { day: number; coins: number; freeAbility: boolean } | null;
  /** Shop › Coins (RULE-META-07..09): store prices, whether Supporter is owned. */
  store: StoreView;
  /** Game Center (RULE-META-12): whether it exists here and who is signed in. */
  gameCenter: GameCenterView;
}

/** RULE-TURN-08: what a rewind costs now and the turn it goes back to. */
export interface RewindOffer {
  price: number;
  turn: number;
}

export interface StoreView {
  available: boolean;
  supporter: boolean;
  products: { id: StoreProductId; price: string }[];
}

/** How long the Game screen holds after a win (Core implode) or loss (desaturate) — GDD §11. */
export const FINALE_MS = { won: 700, lost: 650 } as const;

/** Frame errors (ERR-04): this many within the window stop the game with the error banner. */
export const FRAME_ERROR_LIMIT = 3;
export const FRAME_ERROR_WINDOW_MS = 5000;

export class AppController {
  readonly fsm: Fsm;
  session: GameSession | null = null;
  private results: EndlessResult | null = null;
  private levelResults: LevelResultView | null = null;
  /** Level chosen on the map while the pre-run sheet is open. */
  /** The level of the current (or last finished) level run. */
  private currentLevel: number | null = null;
  private toast: string | null = null;
  /** Toasts waiting for the current one to go (achievement coins, GC-06). */
  private toastQueue: string[] = [];
  /** Free power-ups spent in this run: they count as buys but don't raise the price (DLY-04). */
  private freeUsed = 0;
  /** In-app purchases (ADR 0010): wired to the save at boot. */
  readonly purchases: Purchases;
  /** Game Center (ADR 0012): sign-in, bonus and sync (GC-04). */
  private readonly gc: GameCenterSync;
  private products: StoreView['products'] = [];
  private storeStart: Promise<void> = Promise.resolve();
  private listeners: (() => void)[] = [];
  private settingsReturn: 'HOME' | 'PAUSED' = 'HOME';
  private finale: 'won' | 'lost' | null = null;
  /** The Endless loss already recorded for this run (a continued run records only the rest). */
  private recorded: { score: number; collected: number } | null = null;
  /** Paid rewinds of this run and the last shot to go back to (RULE-TURN-08). */
  private rewinds: RewindState = { used: 0, point: null };
  /** Times of recent frame errors (ERR-04). */
  private frameErrors: number[] = [];
  /** Test hook: fixed seed for the next Endless run (E2E only). */
  nextSeed: number | null = null;
  /** Rewarded ads (RULE-META-06): one showing now, the Run over that already paid, today's count. */
  private adShowing = false;
  private adPaidFor: EndlessResult | null = null;
  private adDay = { day: '', count: 0 };
  private adDayLoad: Promise<void> | null = null;

  constructor(private readonly d: AppDeps) {
    this.fsm = new Fsm({ dev: d.dev, log: d.log });
    this.purchases = new Purchases(d.platform.store, d.store, {
      granted: (_id, coins) => {
        this.showToast(`+${coins.toLocaleString('en-US')} coins`);
      },
      revoked: () => {
        this.showToast('A refunded purchase was removed');
      },
    });
    this.gc = new GameCenterSync(d.platform.gameCenter, d.store, {
      bonus: (coins) => {
        this.queueToasts([`Game Center connected · +${coins} coins`]);
      },
      changed: () => {
        this.notify();
      },
      log: d.log,
    });
    this.fsm.subscribe(() => {
      this.notify();
    });
  }

  boot(): void {
    const r = { opened: false };
    this.d.store.update((s) => {
      r.opened = reconcileUnlocks(s, LEVEL_COUNT);
    });
    if (r.opened) void this.d.store.flush();
    // Achievements met before this build (or before Game Center existed) pay out now (GC-06).
    this.payRewards();
    this.storeStart = this.startStore();
    this.d.platform.lifecycle.onBackground(() => {
      if (this.fsm.state === 'GAME' && !this.finale) this.fsm.go('PAUSED');
      void this.d.store.flush();
    });
    this.d.platform.lifecycle.onForeground(() => {
      // FSM-03: stay on Pause; never auto-resume into a moving turn.
      this.notify();
    });
    this.fsm.go('HOME');
  }

  view(): AppView {
    const s = this.d.store.get();
    return {
      screen: this.fsm.state,
      hasActiveRun: s.activeRun !== null,
      best: s.endless[ENDLESS_STAT_KEYS[s.settings.difficulty][0]],
      runs: s.endless[ENDLESS_STAT_KEYS[s.settings.difficulty][1]],
      coins: s.coins,
      settings: s.settings,
      // Supporter items count as owned while Supporter is (RULE-META-08).
      cosmetics: { owned: ownedIds(s), equipped: s.cosmetics.equipped },
      results: this.results,
      levelResults: this.levelResults,
      levelMap: { levels: this.levelNodes() },
      level: this.levelId(),
      toast: this.toast,
      abilities: s.abilitiesUnlocked.slice(),
      lastAbility: this.lastAbility(),
      canSwapAbility: this.canSwapAbility(),
      tour:
        this.fsm.state === 'HOME' && !s.onboarding.home
          ? 'home'
          : this.fsm.state === 'GAME' && !s.onboarding.game
            ? 'game'
            : null,
      finale: this.finale,
      continueOffer: this.continueOffer(),
      rewindOffer: this.rewindOffer(),
      adAvailable: this.adOffered(),
      daily: this.dailyCard(),
      store: this.storeView(),
      gameCenter: this.gc.view(),
    };
  }

  // ---- Game Center (GDD §13, RULE-META-12..16, ADR 0012) --------------------------------------

  /**
   * Bootstrap calls this once Home has painted (RULE-META-12): asks Game Center to sign the
   * player in, once. Ignored before boot.
   */
  startGameCenter(): Promise<void> {
    if (this.fsm.state === 'BOOT') return Promise.resolve();
    return this.gc.start();
  }

  /** Home's trophy button and the Settings rows: Apple's own view (signed in only). */
  showGameCenter(view: 'leaderboards' | 'achievements'): void {
    this.gc.show(view);
  }

  // ---- in-app purchases: Shop › Coins (GDD §13, RULE-META-07..09, RULE-META-18) ------------

  /** Listen for transactions, read entitlements and prices (a failure leaves the store closed). */
  private async startStore(): Promise<void> {
    try {
      await this.purchases.start();
      const list = await this.purchases.products();
      this.products = list.map((p) => ({ id: p.id, price: p.displayPrice }));
    } catch (e) {
      this.d.log(`store: ${e instanceof Error ? e.message : String(e)}`);
      this.products = [];
    }
    this.notify();
  }

  /** Resolves once the store has started (tests, E2E). */
  storeReady(): Promise<void> {
    return this.storeStart;
  }

  /** Resolves once every queued purchase and refund is handled (tests). */
  storeIdle(): Promise<void> {
    return this.purchases.idle();
  }

  private storeView(): StoreView {
    const available = this.purchases.available() && this.products.length > 0;
    return {
      available,
      supporter: this.d.store.get().purchases.supporter,
      products: available ? this.products : [],
    };
  }

  /** Shop › Coins › a pack or Supporter. Coins arrive with the verified transaction. */
  async buyProduct(id: StoreProductId): Promise<void> {
    if (!(id in PRODUCT_COINS)) return;
    const r = await this.purchases.buy(id);
    await this.purchases.idle();
    if (r === 'pending') this.showToast('Waiting for approval');
    else if (r === 'failed') this.showToast("The purchase didn't go through");
    this.notify();
  }

  /** Shop › Coins or Settings › Restore purchases (RULE-META-09). */
  async restorePurchases(): Promise<void> {
    const r = await this.purchases.restore().catch(() => 'nothing' as const);
    this.showToast(r === 'restored' ? 'Purchases restored' : 'Nothing to restore');
  }

  /** Shop › Coins › Redeem code: Apple's sheet; a redeemed product arrives as a purchase. */
  async redeemCode(): Promise<void> {
    await this.purchases.redeemCode().catch(() => undefined);
  }

  // ---- rewards: daily streak and achievement coins (GDD §13, RULE-META-10, RULE-META-15) ------

  private dailyCard(): AppView['daily'] {
    const s = this.d.store.get();
    if (this.fsm.state !== 'HOME' || !s.onboarding.home) return null;
    const st = dailyState(s, this.today());
    if (!st.claimable) return null;
    return {
      day: st.day,
      coins: DAILY_COINS[st.day - 1] ?? 0,
      freeAbility: st.day === 7,
    };
  }

  /** Home › Daily reward › Claim: pays today's reward and writes it at once (DLY-02, DLY-03). */
  async claimDaily(): Promise<boolean> {
    if (this.dailyCard() === null) return false;
    const today = this.today();
    const r = { ok: false };
    this.d.store.update((s) => {
      r.ok = claimDaily(s, today) !== null;
    });
    this.notify();
    await this.d.store.flush();
    return r.ok;
  }

  /** Pay every achievement now met (GC-06), write it, and toast each one. */
  private payRewards(): void {
    const r: { paid: ReturnType<typeof payAchievements> } = { paid: [] };
    this.d.store.update((s) => {
      r.paid = payAchievements(s);
    });
    if (r.paid.length === 0) return;
    void this.d.store.flush();
    this.queueToasts(r.paid.map((p) => `${p.title} · +${p.coins} coins`));
  }

  private queueToasts(msgs: string[]): void {
    this.toastQueue.push(...msgs);
    if (this.toast === null) this.nextToast();
  }

  private nextToast(): void {
    const next = this.toastQueue.shift();
    if (next !== undefined) this.showToast(next);
  }

  // ---- coins in play: continue, bought abilities, rewarded ads (GDD §8, §9.1, §13) ------------

  private continueOffer(): AppView['continueOffer'] {
    const run = this.session?.run;
    if (this.fsm.state !== 'RESULTS' || !run || run.state.phase !== 'LOST') return null;
    if (run.config.mode.kind !== 'endless') return null;
    const price = continuePrice(run.state.revives);
    return price === null ? null : { price, adAvailable: this.d.platform.ads.available() };
  }

  /** Results › Continue: pay, wipe the bottom rows and play on (RULE-END-06). */
  continueRun(): boolean {
    const offer = this.continueOffer();
    const s = this.session;
    if (!offer || !s || this.d.store.get().coins < offer.price) return false;
    // Revive first (its turn snapshot goes into the save), then pay, and write both at once (FSM-10).
    if (!s.revive()) return false;
    // Nothing to rewind until the next shot (RULE-TURN-08): the wiped rows stay wiped.
    this.rewinds = { used: this.rewinds.used, point: null };
    const rw = { ...this.rewinds };
    this.d.store.update((save) => {
      spend(save, offer.price);
      save.activeRewind = rw;
    });
    void this.d.store.flush();
    this.results = null;
    this.fsm.go('GAME');
    return true;
  }

  /**
   * A rewind of the last shot on offer now (RULE-TURN-08): while aiming with nothing armed, or on
   * the lose screens; never on the first turn, right after a rewind or a Continue, or after five.
   */
  rewindOffer(): RewindOffer | null {
    const s = this.session;
    const point = this.rewinds.point;
    const price = rewindPrice(this.rewinds.used);
    if (!s || !point || price === null) return null;
    const st = s.run.state;
    if (this.fsm.state === 'GAME') {
      if (st.phase !== 'AIMING' || st.pendingAbility !== null || point.snap.turn >= st.turn)
        return null;
    } else if (this.fsm.state !== 'RESULTS' || st.phase !== 'LOST') return null;
    return { price, turn: point.snap.turn };
  }

  /** HUD › Rewind (or Rewind last turn on a lose screen): pay and take the last shot back. */
  rewind(): boolean {
    const offer = this.rewindOffer();
    const s = this.session;
    const point = this.rewinds.point;
    if (!offer || !s || !point || this.d.store.get().coins < offer.price) return false;
    const fromResults = this.fsm.state === 'RESULTS';
    if (!s.rewindTo(point)) {
      this.rewinds = { used: this.rewinds.used, point: null };
      this.showToast("That turn can't be rewound");
      return false;
    }
    // The spend, the restored turn (written by onTurnStart) and the count go to disk together.
    this.rewinds = { used: this.rewinds.used + 1, point: null };
    const rw = { ...this.rewinds };
    const endless = this.currentLevel === null;
    this.d.store.update((save) => {
      spend(save, offer.price);
      if (endless) save.activeRewind = rw;
    });
    void this.d.store.flush();
    if (fromResults) {
      this.results = null;
      this.levelResults = null;
      this.fsm.go('GAME');
    } else this.notify();
    return true;
  }

  /** The rewound shot's path on the board now, for the ghost line (RULE-TURN-08), or null. */
  lastShotPreview(): AimPreview | null {
    const s = this.session;
    const dir = s?.lastShot;
    if (!s || !dir || s.run.state.phase !== 'AIMING') return null;
    if (this.fsm.state !== 'GAME' && this.fsm.state !== 'PAUSED') return null;
    return s.run.aimPreview(dir, this.d.store.get().settings.aimGuide);
  }

  /** Price of buying the ability now, or null when it can't be bought (charged, armed, busy). */
  abilityPrice(): number | null {
    const run = this.session?.run;
    if (!run || run.state.phase !== 'AIMING' || run.state.pendingAbility !== null) return null;
    // Only while the meter isn't full: a free use is waiting (RULE-ABL-05).
    if (run.state.meter.charge >= ABILITY_CHARGE_PER_BALL * run.state.ballCount) return null;
    // The cap counts every buy; a stored free power-up costs 0 and doesn't raise the price (DLY-04).
    if (abilityPrice(run.state.abilityBuys) === null) return null;
    if (this.d.store.get().freeAbilities > 0) return 0;
    return abilityPrice(run.state.abilityBuys - this.freeUsed);
  }

  /** The buy chip spends a stored free power-up ("Use free power-up", DLY-03). */
  freeAbility(): boolean {
    return this.abilityPrice() === 0;
  }

  /** HUD › buy the ability with coins (RULE-ABL-05). */
  buyAbility(): boolean {
    const price = this.abilityPrice();
    const run = this.session?.run;
    if (price === null || !run || this.d.store.get().coins < price) return false;
    const s = this.session;
    if (!s || !run.activateAbility({ bought: true }).ok) return false;
    // The armed (or already used) ability is saved with the coins it cost (FSM-09).
    const snap = s.checkpoint();
    const endless = this.currentLevel === null;
    if (price === 0) this.freeUsed += 1;
    this.d.store.update((save) => {
      if (price === 0) save.freeAbilities -= 1;
      else spend(save, price);
      if (endless) {
        save.activeRun = snap;
        save.activeMove = null;
      }
    });
    void this.d.store.flush();
    this.notify();
    return true;
  }

  /**
   * Watch a rewarded ad for coins (RULE-META-06); only ever when the player asks. Limits (ADS-02):
   * Endless Run over only, one reward per Run over, AD_DAILY_CAP a day, never two at once.
   */
  async watchAd(): Promise<boolean> {
    if (!this.adOffered()) return false;
    const results = this.results;
    this.adShowing = true;
    this.notify();
    try {
      await this.adDayLoad;
      if (this.adsLeftToday() <= 0) return false;
      const watched = await this.d.platform.ads.showRewarded();
      if (watched) {
        this.adPaidFor = results;
        const day = this.today();
        this.adDay = { day, count: (this.adDay.day === day ? this.adDay.count : 0) + 1 };
        void this.d.platform.storage.set(AD_KEY, JSON.stringify(this.adDay)).catch(() => undefined);
        this.d.store.update((s) => {
          s.coins += AD_REWARD_COINS;
        });
        void this.d.store.flush();
        this.showToast(`+${AD_REWARD_COINS} coins`);
      }
      return watched;
    } finally {
      this.adShowing = false;
      this.notify();
    }
  }

  /** A rewarded ad can be offered now (`view().adAvailable`). */
  private adOffered(): boolean {
    if (!this.d.platform.ads.available() || this.adShowing) return false;
    if (this.fsm.state !== 'RESULTS' || !this.results || this.adPaidFor === this.results)
      return false;
    this.adDayLoad ??= this.loadAdDay();
    return this.adsLeftToday() > 0;
  }

  private adsLeftToday(): number {
    return this.adDay.day === this.today() ? AD_DAILY_CAP - this.adDay.count : AD_DAILY_CAP;
  }

  private today(): string {
    return this.d.today?.() ?? localDay(new Date(this.d.platform.clock.wallNow()));
  }

  /** Read today's ad count once (it only matters on a Run over); a bad value counts as none. */
  private async loadAdDay(): Promise<void> {
    try {
      const raw = await this.d.platform.storage.get(AD_KEY);
      const v: unknown = raw ? JSON.parse(raw) : null;
      if (typeof v === 'object' && v !== null) {
        const { day, count } = v as Record<string, unknown>;
        if (typeof day === 'string' && typeof count === 'number' && Number.isFinite(count))
          this.adDay = { day, count: Math.max(0, Math.floor(count)) };
      }
    } catch {
      /* unreadable: no ads counted yet today */
    }
    this.notify();
  }

  // ---- first-time tours (GDD §10.1) ----------------------------------------------------------

  /** A tour was finished or skipped: never show it again (written at once). */
  finishTour(which: 'home' | 'game'): void {
    this.d.store.update((s) => {
      s.onboarding[which] = true;
    });
    void this.d.store.flush();
    this.notify();
  }

  /** Settings › Replay tour: both tours show again, starting with Home's. */
  replayTour(): void {
    this.d.store.update((s) => {
      s.onboarding = { home: false, game: false };
    });
    void this.d.store.flush();
    if (this.fsm.state === 'SETTINGS') this.closeSettings();
    this.notify();
  }

  /** Hash of the persisted active-run snapshot (resume flow, E2E-04). */
  savedRunHash(): string | null {
    return this.d.store.get().activeRun?.hash ?? null;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((x) => x !== fn);
    };
  }

  notify(): void {
    for (const l of this.listeners) l();
  }

  // ---- runs ---------------------------------------------------------------------------------

  /** The last ability used, if still unlocked; otherwise the first unlocked (RULE-ABL-01). */
  private lastAbility(): AbilityId {
    const s = this.d.store.get();
    return s.abilitiesUnlocked.includes(s.settings.lastAbility)
      ? s.settings.lastAbility
      : (s.abilitiesUnlocked[0] ?? 'powerShot');
  }

  /** Home › the Core: straight into Endless with the last ability used (RULE-ABL-01, UI-14). */
  endless(): void {
    this.startEndless();
  }

  /** Turn 1 before the first shot, nothing armed or bought, and more than one ability unlocked. */
  canSwapAbility(): boolean {
    const s = this.session;
    if (this.fsm.state !== 'GAME' || !s) return false;
    const st = s.run.state;
    const mode = s.run.config.mode;
    // The run's first turn: Endless Medium / Hard start later (RULE-END-05).
    const first = mode.kind === 'endless' ? ENDLESS_DIFFICULTY[mode.difficulty ?? 'easy'].turn : 1;
    return (
      st.turn === first &&
      st.phase === 'AIMING' &&
      st.pendingAbility === null &&
      st.abilityBuys === 0 &&
      this.d.store.get().abilitiesUnlocked.length > 1
    );
  }

  /**
   * Game › swap tag: restart this run (same seed and mode, so the same board) with the next
   * unlocked ability, keep the placed piece, and remember the choice (RULE-ABL-01).
   */
  swapAbility(): boolean {
    const s = this.session;
    if (!s || !this.canSwapAbility()) return false;
    const unlocked = this.d.store.get().abilitiesUnlocked;
    const cur = s.run.config.ability;
    const next = unlocked[(unlocked.indexOf(cur) + 1) % unlocked.length] ?? cur;
    if (next === cur) return false;
    const placed = s.run.state.pieces.tentative;
    const run = createRun({ ...s.run.config, ability: next });
    if (placed) run.setPlacement(placed);
    this.d.store.update((save) => {
      save.settings.lastAbility = next;
    });
    this.begin(new GameSession(run, this.hooks(this.currentLevel)), this.currentLevel === null);
    return true;
  }

  // ---- levels (GDD §9.2) ---------------------------------------------------------------------

  private levelNodes(): LevelNode[] {
    const s = this.d.store.get();
    const out: LevelNode[] = [];
    for (let id = 1; id <= LEVEL_COUNT; id++)
      out.push({
        id,
        title: levelTitle(id),
        stars: s.levels[String(id)]?.stars ?? 0,
        unlocked: id <= s.highestUnlocked,
      });
    return out;
  }

  /** The level being played, or null (Endless or no run). Cheap: the HUD reads it every frame. */
  levelId(): number | null {
    return this.session ? this.currentLevel : null;
  }

  openLevels(): void {
    if (this.fsm.state === 'HOME') this.fsm.go('LEVEL_MAP');
  }

  levelsBack(): void {
    if (this.fsm.state === 'LEVEL_MAP') this.fsm.go('HOME');
  }

  /** Map › level node (or Results › Next): play it at once (RULE-ABL-01). */
  playLevel(id: number): boolean {
    const from = this.fsm.state;
    if (from !== 'LEVEL_MAP' && from !== 'RESULTS') return false;
    if (levelById(id) === undefined || id > this.d.store.get().highestUnlocked) return false;
    this.startLevel(id);
    return true;
  }

  startLevel(id: number, ability: AbilityId = this.lastAbility()): void {
    const level = levelById(id);
    if (level === undefined) return;
    if (ability !== this.d.store.get().settings.lastAbility)
      this.d.store.update((s) => {
        s.settings.lastAbility = ability;
      });
    this.currentLevel = id;
    const run = createRun({ mode: { kind: 'level', level }, seed: level.seed, ability });
    this.begin(new GameSession(run, this.hooks(id)), false);
  }

  nextLevel(): void {
    const cur = this.levelResults;
    if (this.fsm.state !== 'RESULTS' || !cur?.hasNext) return;
    this.playLevel(cur.level + 1);
  }

  retryLevel(): void {
    const cur = this.levelResults;
    if (this.fsm.state === 'RESULTS' && cur)
      this.startLevel(cur.level, this.session?.run.config.ability);
  }

  toMap(): void {
    if (this.fsm.state !== 'RESULTS') return;
    this.session = null;
    this.fsm.go('LEVEL_MAP');
  }

  /** `difficulty` defaults to the Home switch; Restart passes the run's own (RULE-END-05). */
  startEndless(
    ability: AbilityId = this.lastAbility(),
    difficulty: Difficulty = this.d.store.get().settings.difficulty,
  ): void {
    const seed = this.nextSeed ?? this.d.platform.randomSeed();
    this.nextSeed = null;
    if (ability !== this.d.store.get().settings.lastAbility)
      this.d.store.update((s) => {
        s.settings.lastAbility = ability;
      });
    const run = createRun({ mode: { kind: 'endless', difficulty }, seed, ability });
    this.currentLevel = null;
    this.begin(new GameSession(run, this.hooks(null)));
  }

  /** Restore the saved active run; drops it if it can't be restored. */
  resumeRun(): boolean {
    const { activeRun: snap, activeMove: move, activeRecorded, activeRewind } = this.d.store.get();
    if (!snap) return false;
    try {
      this.currentLevel = null;
      const session = new GameSession(restoreRun(snap, levelById), this.hooks(null));
      this.begin(session, false);
      // A continued run's first loss is already recorded (RULE-END-06, FSM-08).
      // Rewinds keep their count and last shot across Resume (RWD-06).
      this.rewinds = activeRewind
        ? { used: activeRewind.used, point: activeRewind.point }
        : { used: 0, point: null };
      this.recorded = snap.revives > 0 || this.rewinds.used > 0 ? activeRecorded : null;
      // A shot left in flight is finished as fired (RULE-TURN-07, FSM-07).
      if (move) {
        if (!session.replay(move)) {
          this.d.log('resume: the saved shot does not fit the board; aiming again');
          this.d.store.update((s) => {
            s.activeMove = null;
          });
        } else if (session.run.state.phase === 'AIMING')
          this.showToast('Your last shot played out');
      }
      return true;
    } catch (e) {
      this.d.log(`resume failed: ${e instanceof Error ? e.message : String(e)}`);
      this.session = null;
      this.d.store.update((s) => {
        s.activeRun = null;
        s.activeMove = null;
        s.activeRecorded = null;
        s.activeRewind = null;
      });
      if (this.fsm.state === 'GAME') this.fsm.go('HOME');
      this.showToast("Your saved run couldn't be loaded. Tap the Core for a new run.");
      return false;
    }
  }

  pause(): void {
    if (this.fsm.state === 'GAME' && !this.finale) this.fsm.go('PAUSED');
  }

  resume(): void {
    if (this.fsm.state === 'PAUSED') this.fsm.go('GAME');
  }

  /** Pause › Quit: Endless keeps its snapshot (resumable from Home). */
  quit(): void {
    if (this.fsm.state !== 'PAUSED') return;
    this.session = null;
    void this.d.store.flush();
    this.fsm.go('HOME');
  }

  restart(): void {
    if (this.fsm.state !== 'PAUSED') return;
    const level = this.currentLevel;
    const cfg = this.session?.run.config;
    const ability = cfg?.ability;
    this.fsm.go('GAME');
    if (level !== null) this.startLevel(level, ability);
    else if (cfg?.mode.kind === 'endless')
      this.startEndless(cfg.ability, cfg.mode.difficulty ?? 'easy');
    else this.startEndless();
  }

  playAgain(): void {
    if (this.fsm.state === 'RESULTS') this.startEndless();
  }

  home(): void {
    if (this.fsm.state === 'RESULTS' || this.fsm.state === 'SETTINGS') this.fsm.go('HOME');
    this.session = this.fsm.state === 'HOME' ? null : this.session;
  }

  // ---- shop and save management (GDD §13, Tech Spec §6.3) -------------------------------------

  openShop(): void {
    if (this.fsm.state === 'HOME') this.fsm.go('SHOP');
  }

  closeShop(): void {
    if (this.fsm.state === 'SHOP') this.fsm.go('HOME');
  }

  /** Buy (and equip) an item; null on success. Written at once. */
  buy(id: string): PurchaseError | null {
    let err: PurchaseError | null = null;
    this.d.store.update((s) => {
      const r = purchase(s, id);
      if (!r.ok) err = r.error;
    });
    void this.d.store.flush();
    this.notify();
    return err;
  }

  equip(id: string): EquipError | null {
    let err: EquipError | null = null;
    this.d.store.update((s) => {
      const r = equip(s, id);
      if (!r.ok) err = r.error;
    });
    void this.d.store.flush();
    this.notify();
    return err;
  }

  /** Test hook (E2E only): add coins and write at once. */
  grantCoins(n: number): void {
    this.d.store.update((s) => {
      s.coins += n;
    });
    void this.d.store.flush();
    this.notify();
  }

  exportCode(): string {
    return encodeSave(this.d.store.get());
  }

  /** Replace the save with a pasted code; null on success, else why it was refused (no change). */
  importCode(code: string): ImportError | null {
    const r = decodeSave(code);
    if (!r.ok) return r.error;
    // Coins, the run and which tours this device has seen stay with the device (SAV-19).
    void this.d.store.replace(importMerge(this.d.store.get(), r.value));
    this.payRewards();
    this.endPausedRun();
    this.notify();
    return null;
  }

  /** Settings › Reset progress, after two confirmations (RULE-META-04). */
  resetProgress(): void {
    const s = this.d.store.get();
    void this.d.store.replace(
      resetProgress(s, new Date(this.d.platform.clock.wallNow()).toISOString()),
    );
    this.endPausedRun();
    this.showToast('Progress reset');
  }

  /**
   * Reset or Import from Settings opened in Pause: the run in progress belongs to the old save, so
   * it ends there and Settings closes to Home (an Endless run stays resumable if the save kept it).
   */
  private endPausedRun(): void {
    if (this.fsm.state !== 'SETTINGS' || this.settingsReturn !== 'PAUSED') return;
    this.session = null;
    this.currentLevel = null;
    this.settingsReturn = 'HOME';
    this.fsm.go('HOME');
  }

  openSettings(): void {
    const from = this.fsm.state;
    if (from !== 'HOME' && from !== 'PAUSED') return;
    this.settingsReturn = from;
    this.fsm.go('SETTINGS');
  }

  closeSettings(): void {
    if (this.fsm.state === 'SETTINGS') this.fsm.go(this.settingsReturn);
  }

  /** Menu Back (Escape / remote Back). */
  back(): void {
    switch (this.fsm.state) {
      case 'SETTINGS':
        this.closeSettings();
        return;
      case 'SHOP':
        this.closeShop();
        return;
      case 'PAUSED':
        this.resume();
        return;
      case 'RESULTS':
        this.home();
        return;
      case 'LEVEL_MAP':
        this.levelsBack();
        return;
      default:
        return;
    }
  }

  updateSettings(patch: Partial<Settings>): void {
    this.d.store.update((s) => {
      Object.assign(s.settings, patch);
    });
    this.notify();
  }

  /**
   * The game loop caught an exception (Tech Spec §10, ERR-04). Prod: log it, put the run back at
   * the start of its turn ("Turn reset") and go on. False when the game should stop and show the
   * error banner: in dev at once, in prod on the third error within 5 s.
   */
  frameError(e: unknown): boolean {
    const now = this.d.platform.clock.now();
    this.d.log(`frame error: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
    if (this.d.dev) return false;
    this.frameErrors = this.frameErrors.filter((t) => now - t < FRAME_ERROR_WINDOW_MS);
    this.frameErrors.push(now);
    if (this.frameErrors.length >= FRAME_ERROR_LIMIT) return false;
    try {
      this.session?.recover();
    } catch (again) {
      this.d.log(`recover failed: ${again instanceof Error ? again.message : String(again)}`);
      return false;
    }
    return true;
  }

  showToast(msg: string): void {
    this.toast = msg;
    this.notify();
    this.d.platform.clock.setTimeout(() => {
      if (this.toast === msg) {
        this.toast = null;
        this.notify();
        this.nextToast();
      }
    }, 2500);
  }

  // ---- internals -----------------------------------------------------------------------------

  /**
   * The run ended (progress already saved): hold the Game screen for the finale, then show the
   * results. Reduced motion goes straight there.
   */
  private toResults(kind: 'won' | 'lost'): void {
    if (this.d.store.get().settings.reducedMotion) {
      this.fsm.go('RESULTS');
      return;
    }
    this.finale = kind;
    this.notify();
    this.d.platform.clock.setTimeout(() => {
      this.finale = null;
      if (this.fsm.state === 'GAME') this.fsm.go('RESULTS');
      else this.notify();
    }, FINALE_MS[kind]);
  }

  private levelWon(id: number, turns: number, stars: 1 | 2 | 3): void {
    let res = { coins: 0, unlockedLevel: null as number | null, ability: null as AbilityId | null };
    const collected = this.session?.run.state.coinsThisRun ?? 0;
    this.d.store.update((s) => {
      const r = recordLevelWin(s, {
        id,
        turns,
        stars,
        coinsCollected: collected,
        levelCount: LEVEL_COUNT,
      });
      res = { coins: r.coins, unlockedLevel: r.unlockedLevel, ability: r.unlockedAbility };
    });
    void this.d.store.flush();
    this.payRewards();
    this.gc.sync();
    this.levelResults = {
      level: id,
      title: levelTitle(id),
      won: true,
      stars,
      turns,
      coins: res.coins,
      reason: null,
      hasNext: id < LEVEL_COUNT,
      unlocked: res.ability === null ? null : `${ABILITY_NAME[res.ability]} unlocked!`,
    };
    this.toResults('won');
  }

  private begin(session: GameSession, saveNow = true): void {
    this.session = session;
    this.results = null;
    this.levelResults = null;
    this.recorded = null;
    this.freeUsed = 0;
    this.rewinds = { used: 0, point: null };
    if (saveNow) {
      const snap = session.lastSnapshot;
      this.d.store.update((s) => {
        s.activeRun = snap;
        s.activeRewind = { used: 0, point: null };
      });
    }
    const from = this.fsm.state;
    if (from === 'RESULTS' || from === 'HOME' || from === 'LEVEL_MAP') this.fsm.go('GAME');
    else this.notify();
  }

  /** Session hooks; `level` is the level id, or null for Endless. */
  private hooks(level: number | null): SessionHooks {
    return {
      dev: this.d.dev,
      aimGuide: () => this.d.store.get().settings.aimGuide,
      onTurnStart: (snap: RunSnapshot) => {
        // Only Endless is resumable; level runs never touch the saved active run.
        const recorded = this.recorded;
        if (level === null)
          this.d.store.update((s) => {
            s.activeRun = snap;
            s.activeMove = null;
            s.activeRecorded = recorded;
          });
        this.notify();
      },
      onFire: (snap, move) => {
        // The shot can be rewound later for coins (RULE-TURN-08); its own copy of the move.
        this.rewinds = {
          used: this.rewinds.used,
          point: { snap, move: { ...move, recallTick: null } },
        };
        // The shot is final once fired (RULE-TURN-07): written at once, not debounced (FSM-07).
        if (level !== null) return;
        const rw = {
          used: this.rewinds.used,
          point: { snap, move: { ...move, recallTick: null } },
        };
        this.d.store.update((s) => {
          s.activeRun = snap;
          s.activeMove = move;
          s.activeRewind = rw;
        });
        void this.d.store.flush();
      },
      onRecall: (tick) => {
        if (level !== null) return;
        this.d.store.update((s) => {
          if (s.activeMove) s.activeMove.recallTick = tick;
        });
        void this.d.store.flush();
      },
      onWon: (turns, stars) => {
        if (level !== null) this.levelWon(level, turns, stars);
      },
      onLost: (score: number, reason: LoseReason) => {
        if (level !== null) {
          this.levelResults = {
            level,
            title: levelTitle(level),
            won: false,
            stars: 0,
            turns: score,
            coins: 0,
            reason,
            hasNext: false,
            unlocked: null,
          };
          this.toResults('lost');
          return;
        }
        const run = this.session?.run;
        const collected = run?.state.coinsThisRun ?? 0;
        const mode = run?.config.mode;
        const difficulty = mode?.kind === 'endless' ? mode.difficulty : undefined;
        const prior = this.recorded ?? undefined;
        let res = { coins: 0, best: score, newBest: false };
        this.d.store.update((s) => {
          s.activeRun = null;
          s.activeMove = null;
          s.activeRecorded = null;
          s.activeRewind = null;
          res = recordEndless(s, score, collected, { difficulty, prior });
        });
        this.recorded = { score, collected };
        this.results = { score, ...res };
        void this.d.store.flush();
        this.payRewards();
        this.gc.sync();
        this.toResults('lost');
      },
      onToast: (msg: string) => {
        this.showToast(msg);
      },
      onPause: () => {
        this.pause();
      },
      log: this.d.log,
    };
  }
}
