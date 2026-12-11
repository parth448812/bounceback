// In-app purchases (GDD §13 RULE-META-07..09 and RULE-META-18, Tech Spec §7.6 Store, ADR 0010).
// Pure rules on the save, plus `Purchases`, which wires a Store to the SaveStore: coins are added
// and flushed before a transaction is finished, so a crash mid-purchase never loses what was paid.
import type { BuyResult, Store, StoreProductId, StorePurchase } from '../platform/types';
import { unequipSupporter } from './economy';
import { MAX_SAVE_COUNT, MAX_TX_IDS, type SaveStore, type SaveV6 } from './save';

export { MAX_TX_IDS } from './save';

/** Coins each product gives (Supporter: once per device, RULE-META-08). */
export const PRODUCT_COINS: Readonly<Record<StoreProductId, number>> = {
  'coins.500': 500,
  'coins.1500': 1500,
  'coins.3500': 3500,
  'coins.8000': 8000,
  supporter: 1000,
};
export const SUPPORTER_COINS = PRODUCT_COINS.supporter;

const remember = (list: string[], id: string) => {
  list.push(id);
  if (list.length > MAX_TX_IDS) list.splice(0, list.length - MAX_TX_IDS);
};

/** Owning Supporter: the flag, and its coins once (RULE-META-08). Returns the coins added. */
function ownSupporter(s: SaveV6): number {
  s.purchases.supporter = true;
  if (s.purchases.supporterGranted) return 0;
  s.purchases.supporterGranted = true;
  s.coins = Math.min(MAX_SAVE_COUNT, s.coins + SUPPORTER_COINS);
  return SUPPORTER_COINS;
}

/** RULE-META-07: grant a verified transaction once. Returns the coins added (0 if seen before). */
export function grantPurchase(s: SaveV6, productId: StoreProductId, transactionId: string): number {
  if (s.purchases.granted.includes(transactionId)) return 0;
  remember(s.purchases.granted, transactionId);
  if (productId === 'supporter') return ownSupporter(s);
  const n = PRODUCT_COINS[productId];
  s.coins = Math.min(MAX_SAVE_COUNT, s.coins + n);
  return n;
}

/**
 * RULE-META-18: a refund takes back what the purchase gave, never below 0, once per id. A coin
 * pack must have been granted here; a Supporter refund applies while Supporter is owned (it may
 * have come from the store's entitlements, with no transaction id). Returns the coins removed.
 */
export function revokePurchase(
  s: SaveV6,
  productId: StoreProductId,
  transactionId: string,
): number {
  const p = s.purchases;
  if (p.revoked.includes(transactionId)) return 0;
  let n: number;
  if (productId === 'supporter') {
    if (!p.supporter) return 0;
    n = p.supporterGranted ? SUPPORTER_COINS : 0;
    p.supporter = false;
    p.supporterGranted = false;
    // Its ball and theme go with it: Classic and Midnight take their place.
    unequipSupporter(s);
  } else {
    if (!p.granted.includes(transactionId)) return 0;
    n = PRODUCT_COINS[productId];
  }
  remember(p.revoked, transactionId);
  const taken = Math.min(s.coins, n);
  s.coins -= taken;
  return n;
}

export interface PurchaseEvents {
  /** Coins were added by a purchase or Supporter (show the coin burst). */
  granted?(productId: StoreProductId, coins: number): void;
  /** A refund was taken back ("A refunded purchase was removed"). */
  revoked?(productId: StoreProductId): void;
}

/** Wires a Store to the save (Tech Spec §7.6). One instance per app session. */
export class Purchases {
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly store: Store,
    private readonly saves: SaveStore,
    private readonly events: PurchaseEvents = {},
  ) {}

  /** Listen for transactions and refunds, then read entitlements (launch). */
  async start(): Promise<void> {
    this.store.onPurchase((p) => {
      this.queue(() => this.handle(p));
    });
    this.store.onRevoke((r) => {
      this.queue(() => this.revoke(r.productId, r.transactionId));
    });
    if (!this.store.available()) return;
    await this.applyEntitlements(await this.store.entitlements());
  }

  available(): boolean {
    return this.store.available();
  }

  supporter(): boolean {
    return this.saves.get().purchases.supporter;
  }

  products(): Promise<{ id: StoreProductId; displayPrice: string }[]> {
    return this.store.available() ? this.store.products() : Promise.resolve([]);
  }

  /** Only the purchase event grants anything; the result just tells the UI what happened. */
  buy(id: StoreProductId): Promise<BuyResult> {
    if (!this.store.available()) return Promise.resolve('failed');
    return this.store.buy(id).catch((): BuyResult => 'failed');
  }

  /** RULE-META-09: re-read entitlements (Supporter only). */
  async restore(): Promise<'restored' | 'nothing'> {
    if (!this.store.available()) return 'nothing';
    const owned = await this.store.restore();
    await this.applyEntitlements(owned);
    return owned.includes('supporter') ? 'restored' : 'nothing';
  }

  redeemCode(): Promise<void> {
    return this.store.redeemCode();
  }

  /** Resolves when every queued purchase or refund has been handled. */
  async idle(): Promise<void> {
    let seen: Promise<unknown>;
    do {
      seen = this.chain;
      await seen;
    } while (seen !== this.chain);
  }

  /** Change the save and mark it for writing; returns what `fn` returned. */
  private edit<T>(fn: (s: SaveV6) => T): T {
    const out = fn(this.saves.get());
    this.saves.update(() => undefined);
    return out;
  }

  private queue(job: () => Promise<unknown>): void {
    this.chain = this.chain.then(job, job).catch(() => undefined);
  }

  private async handle(p: StorePurchase): Promise<void> {
    const coins = this.edit((s) => grantPurchase(s, p.productId, p.transactionId));
    // Finish only once the save holds what it gave (RULE-META-07); otherwise StoreKit delivers
    // the same transaction again next launch, and the granted id keeps it from paying twice
    // once the write succeeds.
    if (!(await this.saves.flush())) return;
    if (coins > 0) this.events.granted?.(p.productId, coins);
    await p.finish();
  }

  private async revoke(productId: StoreProductId, transactionId: string): Promise<void> {
    const changed = this.edit((s) => {
      const seen = s.purchases.revoked.includes(transactionId);
      revokePurchase(s, productId, transactionId);
      return !seen && s.purchases.revoked.includes(transactionId);
    });
    await this.saves.flush();
    if (changed) this.events.revoked?.(productId);
  }

  private async applyEntitlements(owned: readonly StoreProductId[]): Promise<void> {
    if (!owned.includes('supporter')) return;
    const coins = this.edit(ownSupporter);
    await this.saves.flush();
    if (coins > 0) this.events.granted?.('supporter', coins);
  }
}
