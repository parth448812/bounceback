import { describe, expect, it } from 'vitest';
import { equip, itemState, owns, purchase, recordEndless, walletOf } from './economy';
import { defaultSave, type SaveV3 } from './save';

const fresh = (coins = 0): SaveV3 => ({ ...defaultSave('2026-12-06T00:00:00.000Z'), coins });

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

  it('ECO-07 Endless: best only increases, runs +1, coins = floor(score/10) + collected', () => {
    const s = fresh(5);
    s.endless = { best: 30, runs: 2 };
    expect(recordEndless(s, 27, 4)).toEqual({ coins: 6, best: 30, newBest: false });
    expect(s.endless).toEqual({ best: 30, runs: 3 });
    expect(s.coins).toBe(11);
    // Golden Core coins arrive inside `collected` (coinsThisRun).
    expect(recordEndless(s, 59, 3 + 1)).toEqual({ coins: 9, best: 59, newBest: true });
    expect(s.endless).toEqual({ best: 59, runs: 4 });
    expect(s.coins).toBe(20);
    expect(recordEndless(s, 59, 0).newBest).toBe(false);
  });
});
