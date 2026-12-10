import type { LoseReason } from '../../core/index';

export interface LevelResultsProps {
  level: number;
  title: string;
  won: boolean;
  stars: 0 | 1 | 2 | 3;
  turns: number;
  coins: number;
  reason: LoseReason | null;
  hasNext: boolean;
  unlocked: string | null;
  onNext: () => void;
  onRetry: () => void;
  onMap: () => void;
}

const REASON: Readonly<Record<LoseReason, string>> = { crushed: 'Crushed', coreLost: 'Core lost' };

/** Level results (GDD §10.1): win → stars, coins, Next / Retry / Map; loss → reason, Retry / Map. */
export function LevelResults(p: LevelResultsProps) {
  return (
    <main class="screen results level-results" data-screen="RESULTS" data-testid="level-results">
      <p class="score-label">
        Level {p.level} · {p.title}
      </p>
      {p.won ? (
        <>
          <h2>Core sunk!</h2>
          <p
            class="stars"
            data-testid="stars"
            role="img"
            aria-label={`${p.stars} star${p.stars === 1 ? '' : 's'}`}
          >
            {[1, 2, 3].map((k) => (
              <span key={k} class={k <= p.stars ? 'on' : ''} aria-hidden="true">
                ★
              </span>
            ))}
          </p>
          <p class="sub">
            Cleared in {p.turns} turn{p.turns === 1 ? '' : 's'}
          </p>
          {p.coins > 0 && (
            <p class="coins-won">{`+${p.coins} ${p.coins === 1 ? 'coin' : 'coins'}`}</p>
          )}
          {p.unlocked && <p class="new-best">{p.unlocked}</p>}
        </>
      ) : (
        <>
          <h2>Level failed</h2>
          <p class="score lose-reason" data-testid="lose-reason">
            {p.reason ? REASON[p.reason] : 'Lost'}
          </p>
        </>
      )}
      <nav class="menu">
        {p.won && p.hasNext && (
          <button type="button" class="primary" onClick={p.onNext}>
            Next
          </button>
        )}
        <button type="button" class={p.won ? '' : 'primary'} onClick={p.onRetry}>
          Retry
        </button>
        <button type="button" onClick={p.onMap}>
          Map
        </button>
      </nav>
    </main>
  );
}
