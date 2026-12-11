// Store port over the local Swift `Store` plugin (ios/App/App/StorePlugin.swift, StoreKit 2;
// Tech Spec §7.6, ADR 0010). Pure mapping, so it is unit-tested with a fake plugin (IAP-06).
import { STORE_PRODUCTS, isStoreProduct, type BuyResult, type Store } from './types';

export interface StoreEvent {
  productId: string;
  transactionId: string;
}

/** The Swift plugin's JS surface (`registerPlugin<NativeStorePlugin>('Store')`). */
export interface NativeStorePlugin {
  /** Starts the Transaction.updates listener (once) and replays unfinished transactions. */
  start(): Promise<void>;
  products(o: { ids: string[] }): Promise<{ products: { id: string; displayPrice: string }[] }>;
  buy(o: { id: string }): Promise<{ result: string }>;
  finish(o: { transactionId: string }): Promise<void>;
  entitlements(): Promise<{ ids: string[] }>;
  restore(): Promise<{ ids: string[] }>;
  redeemCode(): Promise<void>;
  addListener(event: 'purchase' | 'revoke', cb: (e: StoreEvent) => void): Promise<unknown>;
}

const BUY_RESULTS: readonly string[] = ['purchased', 'cancelled', 'pending', 'failed'];

export function createNativeStore(plugin: NativeStorePlugin): Store {
  const listening: Promise<unknown>[] = [];
  let started = false;
  // Starts the native side once every listener subscribed in the same tick is attached, so the
  // unfinished transactions it replays (bought while the app was closed) have somewhere to go.
  const listen = (event: 'purchase' | 'revoke', cb: (e: StoreEvent) => void) => {
    listening.push(plugin.addListener(event, cb).catch(() => undefined));
    if (started) return;
    started = true;
    void Promise.resolve()
      .then(() => Promise.all(listening))
      .then(() => plugin.start())
      .catch(() => undefined);
  };
  const ids = (p: Promise<{ ids: string[] }>) =>
    p.then(
      (r) => r.ids.filter(isStoreProduct),
      () => [],
    );
  return {
    available: () => true,
    products: () =>
      plugin.products({ ids: [...STORE_PRODUCTS] }).then(
        (r) =>
          r.products.flatMap((p) =>
            isStoreProduct(p.id) ? [{ id: p.id, displayPrice: p.displayPrice }] : [],
          ),
        () => [],
      ),
    buy: (id) =>
      plugin.buy({ id }).then(
        (r) => (BUY_RESULTS.includes(r.result) ? (r.result as BuyResult) : 'failed'),
        (): BuyResult => 'failed',
      ),
    onPurchase: (cb) => {
      listen('purchase', (e) => {
        const { productId, transactionId } = e;
        if (!isStoreProduct(productId)) return;
        cb({ productId, transactionId, finish: () => plugin.finish({ transactionId }) });
      });
    },
    onRevoke: (cb) => {
      listen('revoke', (e) => {
        if (isStoreProduct(e.productId))
          cb({ productId: e.productId, transactionId: e.transactionId });
      });
    },
    entitlements: () => ids(plugin.entitlements()),
    restore: () => ids(plugin.restore()),
    redeemCode: () => plugin.redeemCode().catch(() => undefined),
  };
}
