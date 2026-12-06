export interface ResultsProps {
  score: number;
  best: number;
  newBest: boolean;
  /** Coins earned by the run. */
  coins: number;
  onPlayAgain: () => void;
  onHome: () => void;
}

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
      <nav class="menu">
        <button type="button" class="primary" onClick={p.onPlayAgain}>
          Play again
        </button>
        <button type="button" onClick={p.onHome}>
          Home
        </button>
      </nav>
    </main>
  );
}
