export interface ResultsProps {
  score: number;
  best: number;
  newBest: boolean;
  /** Coins earned by the run. */
  coins: number;
  onPlayAgain: () => void;
  onHome: () => void;
  /** Coins the player has, and what continuing costs (null = no continue, RULE-END-06). */
  wallet?: number;
  continuePrice?: number | null;
  adAvailable?: boolean;
  onContinue?: () => void;
  onWatchAd?: () => void;
  /** Rewind last turn (RULE-TURN-08): its price, or null when there is none. */
  rewindPrice?: number | null;
  onRewind?: (() => void) | undefined;
}

import { RewindLast } from '../components/Rewind';

const AD_COINS = 25;

/** Endless "Run over" (GDD §10.1, UI-33, UI-38): hero score, chips, Keep going card, actions. */
export function Results(p: ResultsProps) {
  const offer = p.continuePrice != null;
  const rewind = p.rewindPrice ?? null;
  const card = offer || rewind !== null;
  const wallet = p.wallet ?? 0;
  return (
    <main class="screen results run-over" data-screen="RESULTS" data-testid="results">
      <section class="ro-hero">
        <h2 class="ro-kicker">Run over</h2>
        <div class="ro-ring">
          <small>Turn</small>
          <p class="score" data-testid="score">
            {p.score}
          </p>
        </div>
        {p.newBest && <p class="new-best">★ New best!</p>}
        <div class="ro-chips">
          <span class="ro-chip">
            <small>Best</small>
            <b>{p.best}</b>
          </span>
          <span class="ro-chip coins">
            <i class="coin-dot" aria-hidden="true" />
            <b>{`+${p.coins} ${p.coins === 1 ? 'coin' : 'coins'}`}</b>
          </span>
        </div>
      </section>
      {card && (
        <section class="continue-offer ro-continue" data-testid="continue-offer">
          <header class="ro-continue-head">
            <h3>Keep going?</h3>
            <span class="ro-wallet" data-testid="wallet">
              <small>You have</small>
              <i class="coin-dot" aria-hidden="true" />
              {wallet}
              <span class="sr-only"> {wallet === 1 ? 'coin' : 'coins'}</span>
            </span>
          </header>
          {offer && <p class="sub">Clears the bottom rows and keeps your run going.</p>}
          {offer && (
            <button
              type="button"
              class="primary continue-btn"
              aria-label={`Continue for ${p.continuePrice} coins`}
              disabled={wallet < (p.continuePrice ?? 0)}
              onClick={p.onContinue}
            >
              <span>Continue</span>
              <span class="price">
                <i class="coin-dot" aria-hidden="true" />
                {p.continuePrice}
              </span>
              {wallet < (p.continuePrice ?? 0) && (
                <small> · Need {(p.continuePrice ?? 0) - wallet} more</small>
              )}
            </button>
          )}
          {rewind !== null && <RewindLast price={rewind} wallet={wallet} onRewind={p.onRewind} />}
          {p.adAvailable === true && (
            <button
              type="button"
              class="ad-btn"
              aria-label={`Watch an ad for ${AD_COINS} coins`}
              onClick={p.onWatchAd}
            >
              ▶ Watch an ad · +{AD_COINS} <i class="coin-dot" aria-hidden="true" />
            </button>
          )}
        </section>
      )}
      <nav class="ro-actions">
        {/* Focus starts here, never on the paid Continue (UI-49). */}
        <button type="button" class={card ? '' : 'primary'} data-autofocus onClick={p.onPlayAgain}>
          Play again
        </button>
        <button type="button" onClick={p.onHome}>
          Home
        </button>
      </nav>
    </main>
  );
}
