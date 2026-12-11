import { describe, expect, it } from 'vitest';
import { createNativeStore, type NativeStorePlugin, type StoreEvent } from './nativeStore';
import type { StorePurchase } from './types';

/** Fake of the Swift `Store` plugin (ios/App/App/StorePlugin.swift). */
class FakePlugin implements NativeStorePlugin {
  readonly calls: string[] = [];
  readonly finished: string[] = [];
  fail = false;
  buyResult = 'purchased';
  productList: { id: string; displayPrice: string }[] = [
    { id: 'coins.500', displayPrice: '$0.99' },
    { id: 'supporter', displayPrice: '$2.99' },
    { id: 'old.product', displayPrice: '$1.99' },
  ];
  owned = ['supporter', 'old.product'];
  readonly listeners = new Map<string, ((e: StoreEvent) => void)[]>();
  private maybeFail<T>(name: string, value: T): Promise<T> {
    this.calls.push(name);
    return this.fail ? Promise.reject(new Error('native')) : Promise.resolve(value);
  }
  start(): Promise<void> {
    return this.maybeFail('start', undefined);
  }
  products(o: { ids: string[] }) {
    this.calls.push(`ids:${o.ids.join(',')}`);
    return this.maybeFail('products', { products: this.productList });
  }
  buy(o: { id: string }) {
    return this.maybeFail(`buy:${o.id}`, { result: this.buyResult });
  }
  finish(o: { transactionId: string }) {
    this.finished.push(o.transactionId);
    return this.maybeFail('finish', undefined);
  }
  entitlements() {
    return this.maybeFail('entitlements', { ids: this.owned });
  }
  restore() {
    return this.maybeFail('restore', { ids: this.owned });
  }
  redeemCode() {
    return this.maybeFail('redeemCode', undefined);
  }
  addListener(event: 'purchase' | 'revoke', cb: (e: StoreEvent) => void): Promise<unknown> {
    this.calls.push(`listen:${event}`);
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), cb]);
    return Promise.resolve({ remove: () => Promise.resolve() });
  }
  emit(event: 'purchase' | 'revoke', e: StoreEvent): void {
    for (const cb of this.listeners.get(event) ?? []) cb(e);
  }
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('IAP-06 native Store adapter (StoreKit 2 plugin)', () => {
  it('IAP-06 is available and lists only known products with their store prices', async () => {
    const plugin = new FakePlugin();
    const store = createNativeStore(plugin);
    expect(store.available()).toBe(true);
    expect(await store.products()).toEqual([
      { id: 'coins.500', displayPrice: '$0.99' },
      { id: 'supporter', displayPrice: '$2.99' },
    ]);
    expect(plugin.calls).toContain('ids:coins.500,coins.1500,coins.3500,coins.8000,supporter');
  });

  it('IAP-06 maps buy results; an unknown result or a plugin error is failed', async () => {
    const plugin = new FakePlugin();
    const store = createNativeStore(plugin);
    for (const r of ['purchased', 'cancelled', 'pending', 'failed'] as const) {
      plugin.buyResult = r;
      expect(await store.buy('coins.1500')).toBe(r);
    }
    plugin.buyResult = 'weird';
    expect(await store.buy('coins.1500')).toBe('failed');
    plugin.fail = true;
    expect(await store.buy('coins.1500')).toBe('failed');
    expect(plugin.calls).toContain('buy:coins.1500');
  });

  it('IAP-06 plugin errors read as no products, no entitlements and nothing restored', async () => {
    const plugin = new FakePlugin();
    plugin.fail = true;
    const store = createNativeStore(plugin);
    expect(await store.products()).toEqual([]);
    expect(await store.entitlements()).toEqual([]);
    expect(await store.restore()).toEqual([]);
    await expect(store.redeemCode()).resolves.toBeUndefined();
  });

  it('IAP-06 entitlements and restore keep only known product ids', async () => {
    const plugin = new FakePlugin();
    const store = createNativeStore(plugin);
    expect(await store.entitlements()).toEqual(['supporter']);
    expect(await store.restore()).toEqual(['supporter']);
    await store.redeemCode();
    expect(plugin.calls).toContain('redeemCode');
  });

  it('IAP-06 starts the plugin once, after both listeners are attached, so unfinished transactions arrive', async () => {
    const plugin = new FakePlugin();
    const store = createNativeStore(plugin);
    expect(plugin.calls).not.toContain('start');
    store.onPurchase(() => undefined);
    store.onRevoke(() => undefined);
    await flush();
    const starts = plugin.calls.filter((c) => c === 'start');
    expect(starts).toHaveLength(1);
    expect(plugin.calls.indexOf('start')).toBeGreaterThan(plugin.calls.indexOf('listen:revoke'));
    store.onPurchase(() => undefined);
    await flush();
    expect(plugin.calls.filter((c) => c === 'start')).toHaveLength(1);
  });

  it('IAP-06 a purchase event becomes a StorePurchase whose finish() finishes that transaction', async () => {
    const plugin = new FakePlugin();
    const store = createNativeStore(plugin);
    const got: StorePurchase[] = [];
    store.onPurchase((p) => got.push(p));
    plugin.emit('purchase', { productId: 'coins.3500', transactionId: '2000000123' });
    expect(got.map((p) => [p.productId, p.transactionId])).toEqual([['coins.3500', '2000000123']]);
    expect(plugin.finished).toEqual([]);
    await got[0]?.finish();
    expect(plugin.finished).toEqual(['2000000123']);
  });

  it('IAP-06 revoke events reach onRevoke; events for unknown products are ignored', () => {
    const plugin = new FakePlugin();
    const store = createNativeStore(plugin);
    const bought: string[] = [];
    const revoked: string[] = [];
    store.onPurchase((p) => bought.push(p.productId));
    store.onRevoke((r) => revoked.push(`${r.productId}#${r.transactionId}`));
    plugin.emit('purchase', { productId: 'old.product', transactionId: '1' });
    plugin.emit('revoke', { productId: 'old.product', transactionId: '2' });
    plugin.emit('revoke', { productId: 'supporter', transactionId: '3' });
    expect(bought).toEqual([]);
    expect(revoked).toEqual(['supporter#3']);
  });
});
