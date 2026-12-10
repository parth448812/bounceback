# ADR 0012 — Game Center leaderboards and achievements at launch

- **Status:** Accepted (2026-12-10) · amends the PRD non-goal "leaderboards", ADR 0007's "no network calls" wording (the app's own code still makes none) and the M9 plan in the Roadmap

## Context
M9 was going to pick between Game Center and a small AWS backend for leaderboards. In the planning thread "Plan Game Center integration" (2026-12-10), Parth asked how hard Game Center is, whether it needs our own accounts (name, username, password, profile picture), and whether it fits before the next release. He then chose to ship Game Center **in 1.0 (M8)** and said Game Center on iOS is a must, while the AWS and cross-platform work waits for later.

Findings from that thread:
- Game Center is the account. Apple signs the player in and owns their name, nickname, avatar and friends. The game never sees a password, an email or a photo, so no account, profile or auth system of ours is needed.
- Only three future features would need our own identity: our own (AWS) leaderboards, cross-play with Android or Google TV, and cross-platform cloud save. If one happens, the plan is Sign in with Apple, or an anonymous id with a chosen display name and preset avatars (ball skins); never passwords or photo uploads (moderation, privacy label changes and Apple's in-app account deletion rule, Guideline 5.1.1(v)).
- The Capacitor Game Center plugins on npm are stale: `@openforge/capacitor-game-connect` targets Capacitor 5 and `capacitor-game-connect-8` is a one-person fork. GameKit's API surface we need is small.
- Apple's Games app (iOS 26 and later) lists a game's leaderboards, achievements and friend challenges, which helps discovery from launch day.

## Decision
- **Game Center ships in 1.0** on iPhone and iPad: four all-time leaderboards (Endless best per difficulty, total level stars) and ten achievements (GDD §13, RULE-META-12..14). Weekly recurring boards and challenges can be added later from App Store Connect.
- **A local Swift plugin**, `GameCenter`, compiled into the App target and registered like `AudioSession` (Tech Spec §7.6), wraps GameKit: authenticate, submit a score, report achievement progress, open the dashboard. No npm dependency.
- **A `GameCenter` platform port** with `native`, `web` (unavailable, or a fake signed-in player with `?testgc` for E2E) and `fake` adapters. Android and TV report unavailable until Google Play Games is planned.
- **Never required.** Play never waits for sign-in; a player who declines or is offline plays exactly as before. Our only Game Center button appears when the player is signed in. We don't use Apple's floating access point (it would sit over the HUD).
- **Sync from the save, idempotently.** On sign-in and after each recorded Endless run or level win, the app submits current bests and reports achievement progress. GameKit keeps a board's best and never lowers an achievement, so re-sending is harmless and no upload queue is needed.
- **Endless boards only take runs played on this device.** Save v6 keeps `gameCenter` played-bests per difficulty, updated only when a run ends; export codes leave them out and import keeps the device's (like `activeRun`), so a hand-made save code can't post a score. Continued runs count: continues are capped at three (RULE-END-06), which ADR 0010 accepted for fairness.
- **Coins** (Parth, same day): each achievement pays its points in coins once, for every player, signed in or not (RULE-META-15), and the first Game Center sign-in on a device pays a one-time 50-coin bonus (RULE-META-16). The bonus carries a small App Review risk under Guideline 3.2.2 (rewards for actions); if Review objects, `GC_SIGNIN_BONUS = 0` removes it without other changes. Achievement coins reward play, not sign-in, so they carry no such risk.
- **Cheating** is handled the Apple way: scores are client-reported; obvious fakes can be deleted in App Store Connect. Server-verified boards (replaying a run's seed and inputs) stay a later option on AWS.
- **AWS** (Terraform, Lambda, DynamoDB, cloud save, verified daily-challenge boards) stays a later milestone; M9 becomes that plan.

## Consequences
- ✅ Leaderboards and achievements at launch with no server, no cost and no accounts of ours.
- ✅ The game appears with its boards and achievements in Apple's Games app.
- ✅ The privacy label is expected to stay **Data Not Collected**: Game Center data goes to Apple under Apple's own privacy policy, and our code sends nothing to us. Re-check Apple's App Privacy questions at submission.
- ⚠️ The App ID needs the Game Center capability and the App Store provisioning profile must be regenerated (one `ios-bootstrap` run that Parth approves). Leaderboards and achievements are created in App Store Connect and reviewed with 1.0. Their ids can never be reused once live.
- ⚠️ iOS only. Google TV and Android would need Google Play Games (a separate port adapter) later.
- ⚠️ Reset progress can't remove Game Center scores or achievements (Apple keeps them); the Reset confirmation says so.
