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
}

const AD_COINS = 25;

/** Endless results (GDD §10.1): score, best, coins earned. */
export function Results(p: ResultsProps) {
  return (
    <main class="screen results" data-screen="RESULTS" data-testid="results">
      <h2>Run over</h2>
      <p class="score-label">You reached turn</p>
      <p class="score" data-testid="score">
        {p.score}
      </p>
      {p.newBest && <p class="new-best">New best!</p>}
      <p class="sub">Best: turn {p.best}</p>
      <p class="coins-won">
        <i class="coin-dot" aria-hidden="true" />+{p.coins} coins
      </p>
      {p.continuePrice != null && (
        <section class="continue-offer" data-testid="continue-offer">
          <button
            type="button"
            class="primary continue-btn"
            aria-label={`Continue for ${p.continuePrice} coins`}
            disabled={(p.wallet ?? 0) < p.continuePrice}
            onClick={p.onContinue}
          >
            Continue <i class="coin-dot" aria-hidden="true" />
            {p.continuePrice}
            {(p.wallet ?? 0) < p.continuePrice && (
              <small> · Need {p.continuePrice - (p.wallet ?? 0)} more</small>
            )}
          </button>
          <p class="sub">Clears the bottom rows and keeps your run going.</p>
          {p.adAvailable === true && (
            <button
              type="button"
              class="ad-btn"
              aria-label={`Watch an ad for ${AD_COINS} coins`}
              onClick={p.onWatchAd}
            >
              ▶ Watch an ad · +{AD_COINS} coins
            </button>
          )}
        </section>
      )}
      <nav class="menu">
        <button
          type="button"
          class={p.continuePrice != null ? '' : 'primary'}
          onClick={p.onPlayAgain}
        >
          Play again
        </button>
        <button type="button" onClick={p.onHome}>
          Home
        </button>
      </nav>
    </main>
  );
}
