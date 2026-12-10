# ADR 0009 — Opt-in rewarded ads only

- **Status:** Proposed (2026-12-09) · 2026-12-10: Parth scheduled real ads for M9, together with the cloud backend (Roadmap M9) · would amend the PRD non-goal "no ads" and ADR 0007's "no network calls"

## Context
After daily use of 0.7, Parth asked for ad integration "for profit", but only when the player chooses it: an ad for an extra life (continue) or for power-ups. The same pass made coins matter in play (buying abilities, continuing a lost Endless run), so an ad that grants coins covers both.

Today the app makes no network calls, collects no data and has no third-party SDKs (PRD, `PRIVACY.md`, App Store privacy label "Data Not Collected"). Any real ad network (e.g. Google AdMob through a Capacitor plugin) changes all three: network access, an SDK that collects device data, Apple's App Tracking Transparency prompt for personalised ads, a new privacy policy and privacy label, and an AdMob account with app and ad-unit IDs.

## Decision (proposed)
- Rewarded ads only. An ad plays **only** when the player taps "Watch an ad"; watched to the end it grants `AD_REWARD_COINS` (25), closed early it grants nothing. No banners, no interstitials, nothing between levels.
- The game talks to ads through one platform port, `Ads { available(); showRewarded(): Promise<boolean> }` (Tech Spec §7.6). Gameplay and save code never see the network.
- Until an ad network is chosen and wired, the shipping app's `ads.available()` is false and no ad button shows. Dev and E2E web builds have a 3-second test ad behind `?testads`.
- Wiring a real network is its own change: plugin and version noted in Tech Spec §11, `PRIVACY.md` and the App Store privacy label updated, the ATT prompt (or non-personalised ads only), and these docs moved to Accepted.

- Owners of the Supporter pack (ADR 0010) never see an ad: they get the same reward from a "Supporter bonus" button with no ad, and any future ad format is skipped for them too.

## Consequences
- ✅ Everything else in the playtest pass (continue, bought abilities, coins) ships without waiting on ads.
- ✅ The ad decision stays reversible: removing the port's real implementation removes ads.
- ⚠️ Once a real network is added, the "no network calls / no data collected" promise no longer holds; the PRD and privacy policy must say so before release.
