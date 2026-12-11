// Game Center in the app (GDD §13 RULE-META-12/13/16, Tech Spec §7.6, ADR 0012, GC-04): sign in
// once Home has painted, pay the one-time bonus, and send the save's bests and achievement
// progress on sign-in and after each recorded run or level win. Never required: every failure
// is swallowed and only logged.
import { claimSignInBonus, gcSync } from '../meta/gameCenter';
import type { SaveStore } from '../meta/save';
import type { GameCenter, GcPlayer } from '../platform/types';

export interface GameCenterView {
  /** Game Center exists on this device (iPhone/iPad). */
  available: boolean;
  /** The signed-in player's nickname, or null. */
  alias: string | null;
}

export interface GameCenterHooks {
  /** The bonus was paid (already written): show its toast. */
  bonus: (coins: number) => void;
  /** The player changed: redraw. */
  changed: () => void;
  log: (msg: string) => void;
}

export class GameCenterSync {
  private player: GcPlayer | null = null;
  private started = false;

  constructor(
    private readonly gc: GameCenter,
    private readonly store: SaveStore,
    private readonly hooks: GameCenterHooks,
  ) {}

  view(): GameCenterView {
    const available = this.gc.available();
    return { available, alias: available ? (this.player?.alias ?? null) : null };
  }

  /** Ask Game Center to sign the player in; only the first call does anything (RULE-META-12). */
  async start(): Promise<void> {
    if (this.started || !this.gc.available()) return;
    this.started = true;
    this.gc.onPlayer((p) => {
      this.setPlayer(p);
    });
    try {
      this.setPlayer(await this.gc.signIn());
    } catch (e) {
      this.hooks.log(`gamecenter: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Send the save's bests and progress if a player is signed in (RULE-META-13). */
  sync(): void {
    if (this.player === null || !this.gc.available()) return;
    const { scores, progress } = gcSync(this.store.get());
    const quiet = (e: unknown) => {
      this.hooks.log(`gamecenter: ${e instanceof Error ? e.message : String(e)}`);
    };
    try {
      void this.gc.submit(scores).catch(quiet);
      void this.gc.report(progress).catch(quiet);
    } catch (e) {
      quiet(e);
    }
  }

  show(view: 'leaderboards' | 'achievements'): void {
    if (this.player === null || !this.gc.available()) return;
    try {
      this.gc.show(view);
    } catch (e) {
      this.hooks.log(`gamecenter: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** signIn's answer and `player` events both land here; only a change does anything. */
  private setPlayer(p: GcPlayer | null): void {
    if ((p?.alias ?? null) === (this.player?.alias ?? null)) return;
    this.player = p;
    if (p !== null) {
      const paid = { coins: 0 };
      this.store.update((s) => {
        paid.coins = claimSignInBonus(s);
      });
      if (paid.coins > 0) {
        void this.store.flush();
        this.hooks.bonus(paid.coins);
      }
      this.sync();
    }
    this.hooks.changed();
  }
}
