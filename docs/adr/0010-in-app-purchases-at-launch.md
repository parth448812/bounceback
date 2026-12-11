# ADR 0010 — In-app purchases at launch (coin packs + Supporter pack)

- **Status:** Accepted (2026-12-10) · amends the PRD non-goal "no real-money purchases"; ADR 0009 (rewarded ads) stays Proposed

## Context
Before M8, Parth asked whether the game would ever sell coins or ad-free. The M8 planning thread (2026-12-10) laid out options. Parth chose to sell at launch (M8), not in a later milestone. On the same plan he was told the recommended defaults below and didn't change them.

Constraints:
- Coins and an ad-free perk are digital goods, so Apple requires its in-app purchase system (App Review Guideline 3.1.1). Apple keeps 30%, or 15% in the App Store Small Business Program.
- The game has no server and makes no network calls, and the App Store privacy label is "Data Not Collected". Purchases through StoreKit keep that label: Apple processes the payment, and the app collects nothing. An ad SDK would not (ADR 0009).
- One-time purchases need a visible Restore Purchases. Consumables can't be restored by Apple.

## Decision
- **Products** (GDD §13, RULE-META-07..09): four consumable coin packs (500 / 1,500 / 3,500 / 8,000 coins at $0.99 / $2.99 / $4.99 / $9.99) and one non-consumable **Supporter pack** ($2.99: 1,000 coins once, an exclusive ball and theme, and a free "Supporter bonus · +25 coins" wherever "Watch an ad" would appear, with the same limits). No subscriptions, no random rewards, no real-money prices on gameplay actions.
- **One coin balance.** Bought coins are ordinary coins: they buy cosmetics, abilities and continues. Fairness comes from the per-run caps (three continues at 50/100/200; at most five bought ability uses at 15–55, decided 2026-12-10 for QA-T3-08), not from a second currency.
- **StoreKit 2, on device.** A Capacitor StoreKit 2 plugin behind a new `Store` platform port (Tech Spec §7.6), like `Ads`. Verification uses StoreKit 2's signed transactions on the device; no receipt server and no third-party purchase service (RevenueCat and similar add an SDK, a network service and data collection). The plugin is a local Swift StoreKit 2 plugin (`ios/App/App/StorePlugin.swift`, no npm package; Tech Spec §11, chosen when M8 built it on 2026-12-11).
- **Grant once.** A coin pack's coins are added and the save flushed before the transaction is finished, and a transaction id is never granted twice (survives a crash between the two).
- **Refunds take back what they gave** (RULE-META-18, QA-T3-10): a revoked coin pack or Supporter removes its coins (never below 0) and Supporter's perks.
- **Supporter is an entitlement, not save data.** It's read from StoreKit's current entitlements at launch and on Restore; the save only caches it. Reset progress (RULE-META-04) doesn't remove it.
- **Owner gifts through Apple offer codes.** Free offer codes from App Store Connect work for coin packs and the Supporter pack; redemption is fully in-app (a Redeem code button in Shop › Coins opens StoreKit's offer-code sheet; the player never leaves the game). A free Supporter code is also how to give someone ad-free, since Supporter owners never see ads (ADR 0009). No in-house gift-code system (it would need signing keys and couldn't be revoked).
- **Web and tests.** The `web` build sells nothing unless `?teststore` is in the URL (a fake store for E2E); `fake` has `FakeStore`.

## Consequences
- ✅ Revenue from launch without giving up "Data Not Collected" or the offline promise.
- ✅ Ads (ADR 0009) stay optional; the Supporter perk works with or without an ad network.
- ⚠️ First App Store review also reviews every product; the Paid Apps agreement, banking and tax in App Store Connect become M8 blockers that only Parth can clear.
- ⚠️ Bought coins are lost if the app is deleted without an exported save. The purchase sheet says so. Cloud save stays a non-goal for now.
- ⚠️ Endless bests can be helped by bought coins (more continues). Accepted because continues are capped; revisited when Game Center leaderboards were added to 1.0: continued runs still count (ADR 0012).
