import { useEffect, useRef, useState } from 'preact/hooks';
import { focusFirst } from '../focus';

/** Rewards for days 1..7 (GDD RULE-META-10; meta/daily.ts DAILY_COINS). */
const DAY_COINS = [10, 15, 20, 25, 30, 40, 100] as const;
/** How long the coin burst plays before the reward is claimed. */
export const DAILY_CLAIM_MS = 750;
const BURST = 12;

export interface DailyRewardProps {
  /** Today's day of the streak, 1..7. */
  day: number;
  coins: number;
  /** Day 7: a free power-up too. */
  freeAbility: boolean;
  reducedMotion: boolean;
  onClaim: () => void;
}

/** The Daily reward card over Home (GDD RULE-META-10, DLY-03). */
export function DailyReward(p: DailyRewardProps) {
  const [claiming, setClaiming] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  // The card takes focus so a keyboard or remote can claim at once (UI-08), and hands it back to
  // Home's first control when it goes, so a D-pad isn't left on a removed button.
  useEffect(() => {
    btn.current?.focus();
    return () => {
      if (timer.current !== null) clearTimeout(timer.current);
      // The card's DOM is already gone here (Preact 11), so focus that sat on it is on <body>.
      const lost = document.activeElement === null || document.activeElement === document.body;
      const home = document.querySelector('[data-screen="HOME"]');
      if (home && lost) focusFirst(home);
    };
  }, []);
  const what = `${p.coins} coins${p.freeAbility ? ' and a free power-up' : ''}`;
  const claim = () => {
    if (claiming) return;
    if (p.reducedMotion) {
      p.onClaim();
      return;
    }
    setClaiming(true);
    timer.current = setTimeout(p.onClaim, DAILY_CLAIM_MS);
  };
  return (
    <div class={`daily-scrim${claiming ? ' claiming' : ''}`} data-testid="daily-reward">
      <section
        class="daily-card"
        role="dialog"
        aria-modal="true"
        aria-label={`Daily reward, day ${p.day} of 7, ${p.coins} coins`}
      >
        <p class="daily-kicker">Daily reward</p>
        <h2 class="daily-title">Day {p.day}</h2>
        <ol class="daily-strip" aria-hidden="true">
          {DAY_COINS.map((c, i) => {
            const d = i + 1;
            const state = d < p.day ? ' claimed' : d === p.day ? ' today' : '';
            return (
              <li
                key={d}
                class={`daily-day${state}${d === 7 ? ' big' : ''}`}
                data-testid="daily-day"
                aria-current={d === p.day ? 'date' : undefined}
                style={{ '--i': i }}
              >
                <span class="dd-label">Day {d}</span>
                {d < p.day ? (
                  <svg class="dd-check" viewBox="0 0 24 24">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                ) : (
                  <i class="coin-dot" />
                )}
                <span class="dd-coins">{c}</span>
                {d === 7 && <span class="dd-gift">+ power-up</span>}
              </li>
            );
          })}
        </ol>
        <p class="daily-note">Come back tomorrow for day {p.day === 7 ? 1 : p.day + 1}.</p>
        <button
          ref={btn}
          type="button"
          class="primary daily-claim"
          aria-label={`Claim ${what}`}
          onClick={claim}
        >
          Claim
          <span class="price">
            <i class="coin-dot" aria-hidden="true" />
            {p.coins}
          </span>
        </button>
        {claiming && (
          <div class="daily-burst" aria-hidden="true">
            {Array.from({ length: BURST }, (_, i) => (
              <i key={i} class="coin-dot" style={{ '--a': `${(360 / BURST) * i}deg` }} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
