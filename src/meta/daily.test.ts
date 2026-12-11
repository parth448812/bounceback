import { describe, expect, it } from 'vitest';
import {
  DAILY_COINS,
  MAX_FREE_ABILITIES,
  claimDaily,
  dailyState,
  localDate,
} from './daily';
import { defaultSave, type SaveV6 } from './save';

const fresh = (): SaveV6 => ({ ...defaultSave('2026-12-11T00:00:00.000Z'), coins: 0 });
const at = (day: number, last: string | null): SaveV6 => ({ ...fresh(), daily: { day, last } });

describe('daily streak (GDD RULE-META-10)', () => {
  it('DLY-01 dailyState: first day, same day, next day, a gap and a clock moved back', () => {
    expect(dailyState(fresh(), '2026-12-11')).toEqual({ day: 1, claimable: true });
    expect(dailyState(at(3, '2026-12-11'), '2026-12-11')).toEqual({ day: 3, claimable: false });
    expect(dailyState(at(3, '2026-12-10'), '2026-12-11')).toEqual({ day: 4, claimable: true });
    // After day 7 the strip starts again.
    expect(dailyState(at(7, '2026-12-10'), '2026-12-11')).toEqual({ day: 1, claimable: true });
    // Across a month and a year end.
    expect(dailyState(at(2, '2026-11-30'), '2026-12-01')).toEqual({ day: 3, claimable: true });
    expect(dailyState(at(2, '2026-12-31'), '2027-01-01')).toEqual({ day: 3, claimable: true });
    // Skipped days step back one day instead of resetting, never below day 1.
    expect(dailyState(at(4, '2026-12-08'), '2026-12-11')).toEqual({ day: 4, claimable: true });
    expect(dailyState(at(1, '2026-12-01'), '2026-12-11')).toEqual({ day: 1, claimable: true });
    expect(dailyState(at(7, '2026-12-01'), '2026-12-11')).toEqual({ day: 1, claimable: true });
    // The date moved backwards: nothing until it passes the last claim again.
    expect(dailyState(at(5, '2026-12-11'), '2026-12-09')).toEqual({ day: 5, claimable: false });
  });

  it('DLY-02 claimDaily pays 10/15/20/25/30/40 and 100 + a free power-up on day 7, once a day', () => {
    expect(DAILY_COINS).toEqual([10, 15, 20, 25, 30, 40, 100]);
    const s = fresh();
    const days = ['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'];
    const more = ['2026-12-16', '2026-12-17', '2026-12-18'];
    const paid: (number | undefined)[] = [];
    for (const d of [...days, ...more]) {
      const r = claimDaily(s, d);
      paid.push(r?.coins);
      expect(claimDaily(s, d)).toBeNull(); // twice the same day: refused
    }
    expect(paid).toEqual([10, 15, 20, 25, 30, 40, 100, 10]);
    expect(s.coins).toBe(10 + 15 + 20 + 25 + 30 + 40 + 100 + 10);
    expect(s.freeAbilities).toBe(1);
    expect(s.daily).toEqual({ day: 1, last: '2026-12-18' });
  });

  it('DLY-04 at most 3 stored free power-ups; a day-7 claim at 3 still pays; date hops are allowed', () => {
    expect(MAX_FREE_ABILITIES).toBe(3);
    const s = at(6, '2026-12-10');
    s.freeAbilities = 3;
    expect(claimDaily(s, '2026-12-11')).toEqual({ day: 7, coins: 100, freeAbility: false });
    expect(s.freeAbilities).toBe(3);
    expect(s.coins).toBe(100);
    const t = at(6, '2026-12-10');
    t.freeAbilities = 1;
    expect(claimDaily(t, '2026-12-11')).toEqual({ day: 7, coins: 100, freeAbility: true });
    expect(t.freeAbilities).toBe(2);
    // Moving the date forward is accepted (QA-T3-09).
    expect(claimDaily(t, '2027-03-01')?.day).toBe(1);
  });

  it('DLY-01 localDate formats the local calendar day as YYYY-MM-DD', () => {
    expect(localDate(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05');
    expect(localDate(new Date(2026, 11, 31, 0, 0).getTime())).toBe('2026-12-31');
  });
});
