import { describe, expect, it } from 'vitest';
import {
  AD_REWARD_COINS,
  abilityPrice,
  continuePrice,
  equip,
  itemState,
  owns,
  purchase,
  recordEndless,
  MAX_REWINDS,
  rewindPrice,
  ownedIds,
  spend,
  unequipSupporter,
  walletOf,
} from './economy';
import { defaultSave, resetProgress, STARTING_COINS, type SaveV6 } from './save';

const fresh = (coins = 0): SaveV6 => ({ ...defaultSave('2026-12-06T00:00:00.000Z'), coins });

describe('economy (GDD §13, RULE-META-01..03)', () => {
  it('ECO-05 purchase errors and success', () => {
    const s = fresh(60);
    expect(purchase(s, 'ball.gold')).toEqual({ ok: false, error: 'INSUFFICIENT_COINS' });
    expect(purchase(s, 'ball.nope')).toEqual({ ok: false, error: 'UNKNOWN_ITEM' });
    expect(purchase(s, 'ball.classic')).toEqual({ ok: false, error: 'ALREADY_OWNED' });
    expect(purchase(s, 'theme.sage')).toEqual({ ok: false, error: 'ALREADY_OWNED' });
    expect(s.coins).toBe(60);
    expect(purchase(s, 'ball.cherry')).toEqual({ ok: true, value: { coins: 10 } });
    expect(s.coins).toBe(10);
    expect(owns(s, 'ball.cherry')).toBe(true);
    expect(s.cosmetics.equipped.ball).toBe('ball.cherry');
    expect(purchase(s, 'ball.cherry')).toEqual({ ok: false, error: 'ALREADY_OWNED' });
    expect(s.coins).toBe(10);
  });

  it('ECO-05 buying a shop theme owns it and sets the Settings theme; trails equip too', () => {
    const s = fresh(500);
    expect(purchase(s, 'theme.ember').ok).toBe(true);
    expect(s.coins).toBe(200);
    expect(s.cosmetics.owned).toContain('theme.ember');
    expect(s.settings.theme).toBe('ember');
    expect(purchase(s, 'trail.ember').ok).toBe(true);
    expect(s.cosmetics.equipped.trail).toBe('trail.ember');
    expect(s.coins).toBe(100);
  });

  it('ECO-06 equip needs ownership', () => {
    const s = fresh(0);
    expect(equip(s, 'ball.cherry')).toEqual({ ok: false, error: 'NOT_OWNED' });
    expect(equip(s, 'theme.ember')).toEqual({ ok: false, error: 'NOT_OWNED' });
    expect(equip(s, 'hat.top')).toEqual({ ok: false, error: 'UNKNOWN_ITEM' });
    expect(s.cosmetics.equipped).toEqual({ ball: 'ball.classic', trail: 'trail.none' });
    expect(equip(s, 'theme.sand')).toEqual({ ok: true, value: undefined });
    expect(s.settings.theme).toBe('sand');
    s.cosmetics.owned.push('ball.lime');
    expect(equip(s, 'ball.lime').ok).toBe(true);
    expect(s.cosmetics.equipped.ball).toBe('ball.lime');
    expect(equip(s, 'trail.none').ok).toBe(true);
  });

  it('ECO-06 itemState: equipped, owned, or buy with the shortfall', () => {
    const s = fresh(120);
    s.cosmetics.owned.push('ball.lime');
    const w = walletOf(s);
    expect(itemState(w, 'ball.classic')).toEqual({ kind: 'equipped' });
    expect(itemState(w, 'theme.midnight')).toEqual({ kind: 'equipped' });
    expect(itemState(w, 'theme.sage')).toEqual({ kind: 'owned' });
    expect(itemState(w, 'ball.lime')).toEqual({ kind: 'owned' });
    expect(itemState(w, 'ball.cherry')).toEqual({ kind: 'buy', price: 50, short: 0 });
    expect(itemState(w, 'theme.ember')).toEqual({ kind: 'buy', price: 300, short: 180 });
    expect(itemState(w, 'trail.none')).toEqual({ kind: 'equipped' });
  });

  it('ECO-07 Endless: best only increases and runs +1 (both per difficulty), coins = floor(score/5) + 2 × collected', () => {
    const s = fresh(5);
    s.endless = { best: 30, runs: 2, bestMedium: 0, runsMedium: 0, bestHard: 0, runsHard: 0 };
    expect(recordEndless(s, 27, 4)).toEqual({ coins: 13, best: 30, newBest: false });
    expect(s.endless).toEqual({
      best: 30,
      runs: 3,
      bestMedium: 0,
      runsMedium: 0,
      bestHard: 0,
      runsHard: 0,
    });
    expect(s.coins).toBe(18);
    // Golden Core coins arrive inside `collected` (coinsThisRun).
    expect(recordEndless(s, 59, 3 + 1)).toEqual({ coins: 19, best: 59, newBest: true });
    expect(s.endless.best).toBe(59);
    expect(s.coins).toBe(37);
    expect(recordEndless(s, 59, 0).newBest).toBe(false);
    // Medium and Hard keep their own bests.
    expect(recordEndless(s, 40, 0, { difficulty: 'medium' })).toEqual({
      coins: 8,
      best: 40,
      newBest: true,
    });
    expect(recordEndless(s, 31, 0, { difficulty: 'hard' }).best).toBe(31);
    expect(s.endless).toEqual({
      best: 59,
      runs: 5,
      bestMedium: 40,
      runsMedium: 1,
      bestHard: 31,
      runsHard: 1,
    });
  });

  it('ECO-08 prices: abilities 15 + 10 per earlier buy; continues 50, 100, 200, then none; spend', () => {
    expect([0, 1, 2, 4].map(abilityPrice)).toEqual([15, 25, 35, 55]);
    expect([0, 1, 2, 3].map(continuePrice)).toEqual([50, 100, 200, null]);
    expect(AD_REWARD_COINS).toBe(25);
    const s = fresh(40);
    expect(spend(s, 50)).toEqual({ ok: false, error: 'INSUFFICIENT_COINS' });
    expect(s.coins).toBe(40);
    expect(spend(s, 15)).toEqual({ ok: true, value: { coins: 25 } });
    expect(s.coins).toBe(25);
  });

  it('RWD-01 rewindPrice is 20 + 10 per earlier rewind, at most MAX_REWINDS (5) a run (RULE-TURN-08)', () => {
    expect(MAX_REWINDS).toBe(5);
    expect([0, 1, 2, 3, 4].map(rewindPrice)).toEqual([20, 30, 40, 50, 60]);
    expect([5, 6, 50].map(rewindPrice)).toEqual([null, null, null]);
  });

  it('ECO-13 abilityPrice is null from the sixth buy on (MAX_ABILITY_BUYS = 5, RULE-ABL-05)', () => {
    expect([5, 6, 20].map(abilityPrice)).toEqual([null, null, null]);
  });

  it('ECO-09 a continued run records again: no second run, only the coins and turns earned since', () => {
    const s = fresh(0);
    s.endless = { best: 50, runs: 4, bestMedium: 0, runsMedium: 0, bestHard: 0, runsHard: 0 };
    expect(recordEndless(s, 34, 3)).toEqual({ coins: 12, best: 50, newBest: false });
    s.coins -= 50; // paid to continue (the app spends it)
    // Lost again on turn 61 with 7 coins collected in the whole run.
    const r = recordEndless(s, 61, 7, { prior: { score: 34, collected: 3 } });
    expect(r).toEqual({ coins: 26 - 12, best: 61, newBest: true });
    expect(s.endless.runs).toBe(5);
  });

  it('ECO-11 a new save starts with 100 coins, and so does Reset progress (RULE-META-11)', () => {
    expect(STARTING_COINS).toBe(100);
    const s = defaultSave('2026-12-10T00:00:00.000Z');
    expect(s.coins).toBe(100);
    expect(resetProgress({ ...s, coins: 7 }, '2026-12-10T00:00:01.000Z').coins).toBe(100);
  });

  it('IAP-03 Supporter items are owned only with the Supporter pack and never sold for coins', () => {
    const s = fresh(5000);
    const ball = 'ball.supporter-prism';
    const theme = 'theme.supporter-gilded';
    // Without Supporter: locked, not for sale, not equippable.
    expect(owns(s, ball)).toBe(false);
    expect(owns(s, theme)).toBe(false);
    expect(itemState(walletOf(s), ball)).toEqual({ kind: 'supporter' });
    expect(itemState(walletOf(s), theme)).toEqual({ kind: 'supporter' });
    expect(purchase(s, ball)).toEqual({ ok: false, error: 'UNKNOWN_ITEM' });
    expect(purchase(s, theme)).toEqual({ ok: false, error: 'UNKNOWN_ITEM' });
    expect(equip(s, ball)).toEqual({ ok: false, error: 'NOT_OWNED' });
    expect(equip(s, theme)).toEqual({ ok: false, error: 'NOT_OWNED' });
    // A stray id in `owned` doesn't count: only the Supporter flag does.
    s.cosmetics.owned.push(ball);
    expect(owns(s, ball)).toBe(false);
    expect(s.coins).toBe(5000);
    expect(ownedIds(s)).not.toContain(ball);
    // With Supporter: owned (nothing equipped by itself), Equip works like any item.
    s.purchases.supporter = true;
    // The view's owned list (Settings' theme picker) adds them.
    s.cosmetics.owned.pop();
    expect(ownedIds(s)).toEqual([...s.cosmetics.owned, ball, theme]);
    expect(owns(s, ball)).toBe(true);
    expect(itemState(walletOf(s), ball)).toEqual({ kind: 'owned' });
    expect(s.cosmetics.equipped.ball).toBe('ball.classic');
    expect(s.settings.theme).toBe('midnight');
    expect(equip(s, ball).ok).toBe(true);
    expect(equip(s, theme).ok).toBe(true);
    expect(s.cosmetics.equipped.ball).toBe(ball);
    expect(s.settings.theme).toBe('supporter-gilded');
    expect(itemState(walletOf(s), ball)).toEqual({ kind: 'equipped' });
    expect(itemState(walletOf(s), theme)).toEqual({ kind: 'equipped' });
    expect(purchase(s, ball)).toEqual({ ok: false, error: 'UNKNOWN_ITEM' });
    expect(s.coins).toBe(5000);
  });

  it('IAP-05 unequipSupporter puts Classic and Midnight back in place of Supporter items only', () => {
    const s = fresh(0);
    s.purchases.supporter = true;
    s.cosmetics.owned.push('trail.comet');
    equip(s, 'ball.supporter-prism');
    equip(s, 'theme.supporter-gilded');
    equip(s, 'trail.comet');
    unequipSupporter(s);
    expect(s.cosmetics.equipped).toEqual({ ball: 'ball.classic', trail: 'trail.comet' });
    expect(s.settings.theme).toBe('midnight');
    // Other equipped items stay.
    s.cosmetics.owned.push('ball.lime');
    equip(s, 'ball.lime');
    equip(s, 'theme.sand');
    unequipSupporter(s);
    expect(s.cosmetics.equipped.ball).toBe('ball.lime');
    expect(s.settings.theme).toBe('sand');
  });
});
