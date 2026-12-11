import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../tests/support/fakes';
import { FakeStorage, FakeStore } from '../platform/fake';
import type { Storage } from '../platform/types';
import {
  MAX_TX_IDS,
  PRODUCT_COINS,
  Purchases,
  SUPPORTER_COINS,
  grantPurchase,
  revokePurchase,
} from './purchases';
import { SAVE_KEY, SaveStore, defaultSave, resetProgress, type SaveV6 } from './save';

const fresh = (coins = 0): SaveV6 => ({ ...defaultSave('2026-12-11T00:00:00.000Z'), coins });

function setup(coins = 0, storage: Storage = new FakeStorage()) {
  const store = new FakeStore();
  const saves = new SaveStore(storage, new FakeClock(0), fresh(coins));
  const p = new Purchases(store, saves);
  return { store, saves, p, storage };
}

const storedCoins = (s: FakeStorage) =>
  (JSON.parse(s.data.get(SAVE_KEY) ?? '{}') as { coins?: number }).coins;

describe('in-app purchases (GDD §13, RULE-META-07..09, RULE-META-18)', () => {
  it('IAP-01 a verified coins.1500 adds 1,500 coins, flushes, then finishes; the same id again grants nothing', async () => {
    expect(PRODUCT_COINS).toEqual({
      'coins.500': 500,
      'coins.1500': 1500,
      'coins.3500': 3500,
      'coins.8000': 8000,
      supporter: 1000,
    });
    const storage = new FakeStorage();
    const { store, saves, p } = setup(10, storage);
    await p.start();
    const order: string[] = [];
    store.emitPurchase('coins.1500', 'tx-1', () => {
      // By the time the transaction is finished, the coins are already in storage.
      order.push(`finish@${storedCoins(storage)}`);
    });
    await p.idle();
    expect(order).toEqual(['finish@1510']);
    expect(saves.get().coins).toBe(1510);
    expect(saves.get().purchases.granted).toEqual(['tx-1']);
    // Delivered again (e.g. unfinished last session): finished without coins.
    store.emitPurchase('coins.1500', 'tx-1', () => order.push('again'));
    await p.idle();
    expect(order).toEqual(['finish@1510', 'again']);
    expect(saves.get().coins).toBe(1510);
  });

  it('IAP-01 a save that cannot be written leaves the transaction open for next launch', async () => {
    const storage = new FakeStorage();
    storage.failWrites = true;
    const { store, saves, p } = setup(0, storage);
    await p.start();
    let finished = false;
    store.emitPurchase('coins.500', 'tx-9', () => {
      finished = true;
    });
    await p.idle();
    expect(finished).toBe(false);
    // Coins are in memory; on the next launch the same transaction arrives and is granted again.
    expect(saves.get().coins).toBe(500);
  });

  it('IAP-01 grantPurchase keeps only the last 50 transaction ids', () => {
    const s = fresh();
    for (let i = 0; i < MAX_TX_IDS + 5; i++)
      expect(grantPurchase(s, 'coins.500', `t${i}`)).toBe(500);
    expect(s.purchases.granted).toHaveLength(MAX_TX_IDS);
    expect(s.purchases.granted[0]).toBe('t5');
    expect(grantPurchase(s, 'coins.500', `t${MAX_TX_IDS + 4}`)).toBe(0);
  });

  it('IAP-02 cancelled, pending and failed purchases change nothing', async () => {
    const { store, saves, p } = setup(25);
    await p.start();
    for (const r of ['cancelled', 'pending', 'failed'] as const) {
      store.nextResult = r;
      expect(await p.buy('coins.8000')).toBe(r);
      await p.idle();
    }
    expect(saves.get().coins).toBe(25);
    expect(saves.get().purchases.granted).toEqual([]);
    store.nextResult = 'purchased';
    expect(await p.buy('coins.500')).toBe('purchased');
    await p.idle();
    expect(saves.get().coins).toBe(525);
    expect(store.finished).toHaveLength(1);
  });

  it('IAP-02 an unavailable store sells nothing', async () => {
    const { store, saves, p } = setup(25);
    store.ready = false;
    await p.start();
    expect(p.available()).toBe(false);
    expect(await p.buy('coins.500')).toBe('failed');
    expect(await p.products()).toEqual([]);
    expect(saves.get().coins).toBe(25);
  });

  it('IAP-03 a Supporter entitlement grants 1,000 coins once and survives relaunch, Restore and Reset', async () => {
    expect(SUPPORTER_COINS).toBe(1000);
    const storage = new FakeStorage();
    const { store, saves, p } = setup(0, storage);
    store.owned = ['supporter'];
    await p.start();
    expect(saves.get().coins).toBe(1000);
    expect(saves.get().purchases.supporter).toBe(true);
    expect(p.supporter()).toBe(true);
    expect(storedCoins(storage)).toBe(1000);
    // Relaunch with the same save: no second grant.
    const again = new Purchases(store, saves);
    await again.start();
    expect(saves.get().coins).toBe(1000);
    expect(await again.restore()).toBe('restored');
    expect(saves.get().coins).toBe(1000);
    // Reset progress keeps the entitlement and never pays its coins again.
    await saves.replace(resetProgress(saves.get(), '2026-12-12T00:00:00.000Z'));
    const after = new Purchases(store, saves);
    await after.start();
    expect(saves.get().purchases.supporter).toBe(true);
    expect(saves.get().coins).toBe(100);
  });

  it('IAP-03 buying Supporter grants it like the entitlement; Restore without it says nothing to restore', async () => {
    const { store, saves, p } = setup(0);
    await p.start();
    expect(await p.restore()).toBe('nothing');
    expect(await p.buy('supporter')).toBe('purchased');
    await p.idle();
    expect(saves.get().coins).toBe(1000);
    expect(saves.get().purchases.supporter).toBe(true);
    // The entitlement read later doesn't pay again.
    store.owned = ['supporter'];
    expect(await p.restore()).toBe('restored');
    expect(saves.get().coins).toBe(1000);
  });

  it('IAP-04 Redeem code opens the store sheet; a redeemed product arrives as a purchase', async () => {
    const { store, saves, p } = setup(0);
    await p.start();
    await p.redeemCode();
    expect(store.redeemed).toBe(1);
    store.emitPurchase('supporter', 'gift-1');
    await p.idle();
    expect(saves.get().purchases.supporter).toBe(true);
    expect(saves.get().coins).toBe(1000);
  });

  it('IAP-05 a refund takes back what it gave, never below 0, once', async () => {
    const { store, saves, p } = setup(0);
    await p.start();
    store.emitPurchase('coins.1500', 'tx-1');
    await p.idle();
    saves.update((s) => {
      s.coins -= 1000; // spent some
    });
    store.emitRevoke('coins.1500', 'tx-1');
    await p.idle();
    expect(saves.get().coins).toBe(0);
    expect(saves.get().purchases.revoked).toEqual(['tx-1']);
    saves.update((s) => {
      s.coins = 50;
    });
    store.emitRevoke('coins.1500', 'tx-1');
    await p.idle();
    expect(saves.get().coins).toBe(50);
    // An id never granted changes nothing.
    store.emitRevoke('coins.8000', 'tx-unknown');
    await p.idle();
    expect(saves.get().coins).toBe(50);
    expect(saves.get().purchases.revoked).toEqual(['tx-1']);
  });

  it('IAP-05 a revoked Supporter loses its coins and perks; buying it again grants it again', () => {
    const s = fresh(0);
    expect(grantPurchase(s, 'supporter', 'sup-1')).toBe(1000);
    s.coins = 1200;
    expect(revokePurchase(s, 'supporter', 'sup-1')).toBe(1000);
    expect(s.coins).toBe(200);
    expect(s.purchases.supporter).toBe(false);
    expect(revokePurchase(s, 'supporter', 'sup-1')).toBe(0);
    expect(grantPurchase(s, 'supporter', 'sup-2')).toBe(1000);
    expect(s.purchases.supporter).toBe(true);
    expect(s.coins).toBe(1200);
  });

  it('IAP-03 owning Supporter equips nothing by itself', () => {
    const s = fresh(0);
    grantPurchase(s, 'supporter', 'sup-1');
    expect(s.cosmetics.equipped).toEqual({ ball: 'ball.classic', trail: 'trail.none' });
    expect(s.settings.theme).toBe('midnight');
  });

  it('IAP-05 a revoked Supporter puts Classic and Midnight back in place of its equipped ball and theme', async () => {
    const { store, saves, p } = setup(0);
    await p.start();
    store.emitPurchase('supporter', 'sup-1');
    await p.idle();
    saves.update((s) => {
      s.cosmetics.equipped.ball = 'ball.supporter-prism';
      s.settings.theme = 'supporter-gilded';
    });
    store.emitRevoke('supporter', 'sup-1');
    await p.idle();
    expect(saves.get().purchases.supporter).toBe(false);
    expect(saves.get().cosmetics.equipped.ball).toBe('ball.classic');
    expect(saves.get().settings.theme).toBe('midnight');
    // A refund that leaves other items equipped changes nothing else.
    const s = fresh(0);
    s.cosmetics.owned.push('ball.lime', 'theme.ember');
    s.cosmetics.equipped.ball = 'ball.lime';
    s.settings.theme = 'ember';
    grantPurchase(s, 'supporter', 'sup-2');
    revokePurchase(s, 'supporter', 'sup-2');
    expect(s.cosmetics.equipped.ball).toBe('ball.lime');
    expect(s.settings.theme).toBe('ember');
  });
});
