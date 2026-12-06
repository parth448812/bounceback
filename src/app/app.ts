// App controller: screens (FSM), save, lifecycle, and the current game session.
import { createRun, restoreRun, type AbilityId, type RunSnapshot } from '../core/index';
import type { SaveStore, Settings } from '../meta/save';
import type { Platform } from '../platform/types';
import { Fsm, type Screen } from './fsm';
import { GameSession, type SessionHooks } from './session';

export interface AppDeps {
  platform: Platform;
  store: SaveStore;
  dev: boolean;
  log: (msg: string) => void;
}

export interface EndlessResult {
  score: number;
  best: number;
  newBest: boolean;
}

export interface AppView {
  screen: Screen;
  hasActiveRun: boolean;
  best: number;
  runs: number;
  coins: number;
  settings: Settings;
  results: EndlessResult | null;
  toast: string | null;
  /** Unlocked abilities (pre-run sheet) and the last one used. */
  abilities: AbilityId[];
  lastAbility: AbilityId;
}

export class AppController {
  readonly fsm: Fsm;
  session: GameSession | null = null;
  private results: EndlessResult | null = null;
  private toast: string | null = null;
  private listeners: (() => void)[] = [];
  private settingsReturn: 'HOME' | 'PAUSED' = 'HOME';
  /** Test hook: fixed seed for the next Endless run (E2E only). */
  nextSeed: number | null = null;

  constructor(private readonly d: AppDeps) {
    this.fsm = new Fsm({ dev: d.dev, log: d.log });
    this.fsm.subscribe(() => {
      this.notify();
    });
  }

  boot(): void {
    this.d.platform.lifecycle.onBackground(() => {
      if (this.fsm.state === 'GAME') this.fsm.go('PAUSED');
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
      best: s.endless.best,
      runs: s.endless.runs,
      coins: s.coins,
      settings: s.settings,
      results: this.results,
      toast: this.toast,
      abilities: s.abilitiesUnlocked.slice(),
      lastAbility: this.lastAbility(),
    };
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

  /** Home › the Core: the pre-run sheet when there is a choice of ability, else straight in (UI-14). */
  endless(): void {
    if (this.d.store.get().abilitiesUnlocked.length > 1) {
      if (this.fsm.state === 'HOME') this.fsm.go('PRE_RUN');
      return;
    }
    this.startEndless();
  }

  preRunBack(): void {
    if (this.fsm.state === 'PRE_RUN') this.fsm.go('HOME');
  }

  startEndless(ability: AbilityId = this.lastAbility()): void {
    const seed = this.nextSeed ?? this.d.platform.randomSeed();
    this.nextSeed = null;
    if (ability !== this.d.store.get().settings.lastAbility)
      this.d.store.update((s) => {
        s.settings.lastAbility = ability;
      });
    const run = createRun({ mode: { kind: 'endless' }, seed, ability });
    this.begin(new GameSession(run, this.hooks()));
  }

  /** Restore the saved active run; drops it if it can't be restored. */
  resumeRun(): boolean {
    const snap = this.d.store.get().activeRun;
    if (!snap) return false;
    try {
      this.begin(new GameSession(restoreRun(snap), this.hooks()), false);
      return true;
    } catch (e) {
      this.d.log(`resume failed: ${e instanceof Error ? e.message : String(e)}`);
      this.d.store.update((s) => {
        s.activeRun = null;
      });
      this.showToast('Saved run could not be restored');
      return false;
    }
  }

  pause(): void {
    if (this.fsm.state === 'GAME') this.fsm.go('PAUSED');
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
    this.fsm.go('GAME');
    this.startEndless();
  }

  playAgain(): void {
    if (this.fsm.state === 'RESULTS') this.startEndless();
  }

  home(): void {
    if (this.fsm.state === 'RESULTS' || this.fsm.state === 'SETTINGS') this.fsm.go('HOME');
    this.session = this.fsm.state === 'HOME' ? null : this.session;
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
      case 'PAUSED':
        this.resume();
        return;
      case 'RESULTS':
        this.home();
        return;
      case 'PRE_RUN':
        this.preRunBack();
        return;
      default:
        return;
    }
  }

  updateSettings(patch: Partial<Settings>): void {
    this.d.store.update((s) => {
      Object.assign(s.settings, patch);
    });
    this.d.platform.audio.setEnabled(this.d.store.get().settings.sound);
    this.notify();
  }

  showToast(msg: string): void {
    this.toast = msg;
    this.notify();
    this.d.platform.clock.setTimeout(() => {
      if (this.toast === msg) {
        this.toast = null;
        this.notify();
      }
    }, 2500);
  }

  // ---- internals -----------------------------------------------------------------------------

  private begin(session: GameSession, saveNow = true): void {
    this.session = session;
    this.results = null;
    if (saveNow) {
      const snap = session.lastSnapshot;
      this.d.store.update((s) => {
        s.activeRun = snap;
      });
    }
    if (this.fsm.state === 'RESULTS' || this.fsm.state === 'HOME' || this.fsm.state === 'PRE_RUN')
      this.fsm.go('GAME');
    else this.notify();
  }

  private hooks(): SessionHooks {
    return {
      dev: this.d.dev,
      aimGuide: () => this.d.store.get().settings.aimGuide,
      onTurnStart: (snap: RunSnapshot) => {
        this.d.store.update((s) => {
          s.activeRun = snap;
        });
        this.notify();
      },
      onLost: (score: number) => {
        const prev = this.d.store.get().endless.best;
        const newBest = score > prev;
        this.d.store.update((s) => {
          s.activeRun = null;
          s.endless.runs += 1;
          if (newBest) s.endless.best = score;
        });
        this.results = { score, best: Math.max(prev, score), newBest };
        void this.d.store.flush();
        this.fsm.go('RESULTS');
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
