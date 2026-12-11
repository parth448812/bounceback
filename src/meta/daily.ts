// Daily streak (GDD RULE-META-10, Tech Spec §7.6): pure functions of the save and a local date
// string `YYYY-MM-DD` that the app builds from the wall clock.
import { MAX_FREE_ABILITIES, MAX_SAVE_COUNT, type SaveV6 } from './save';

export { MAX_FREE_ABILITIES } from './save';

/** Coins for days 1..7; day 7 also stores a free power-up. */
export const DAILY_COINS: readonly number[] = [10, 15, 20, 25, 30, 40, 100];

export interface DailyState {
  /** The day the card shows: the next one to claim, or today's claimed day. */
  day: number;
  claimable: boolean;
}

/** Whole days from `a` to `b` (both YYYY-MM-DD). */
function daysBetween(a: string, b: string): number {
  const ms = (d: string) => {
    const [y = 0, m = 1, day = 1] = d.split('-').map(Number);
    return Date.UTC(y, m - 1, day);
  };
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

/** DLY-01: what the Daily reward card shows today. */
export function dailyState(s: SaveV6, today: string): DailyState {
  const { day, last } = s.daily;
  if (last === null || day < 1) return { day: 1, claimable: true };
  const gap = daysBetween(last, today);
  if (gap <= 0) return { day, claimable: false };
  const next = (day % 7) + 1;
  // A missed day steps back one day instead of resetting, never below day 1.
  return { day: gap === 1 ? next : Math.max(1, next - 1), claimable: true };
}

/** DLY-02: claim today's reward; null when nothing can be claimed. */
export function claimDaily(
  s: SaveV6,
  today: string,
): { day: number; coins: number; freeAbility: boolean } | null {
  const st = dailyState(s, today);
  if (!st.claimable) return null;
  const coins = DAILY_COINS[st.day - 1] ?? 0;
  s.coins = Math.min(MAX_SAVE_COUNT, s.coins + coins);
  const freeAbility = st.day === 7 && s.freeAbilities < MAX_FREE_ABILITIES;
  if (freeAbility) s.freeAbilities += 1;
  s.daily = { day: st.day, last: today };
  return { day: st.day, coins, freeAbility };
}

/** The local calendar day of a wall-clock time, as YYYY-MM-DD. */
export function localDate(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
