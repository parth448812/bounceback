# Bounceback — Roadmap

Each milestone starts by writing its tests (mapping in [Test Plan §6](06-TEST-PLAN.md#6-milestone--test-mapping)) and ends when its Definition of Done (DoD) is met. Estimates assume ~8 focused hours/week.

| # | Milestone | Est. | Outcome |
|---|---|---|---|
| M0 | Foundations | 1 wk | Repo, tooling, CI, unsigned iOS + Android builds in CI |
| M1 | Core simulation | 2 wk | Endless rules (squares, rings) headless and fully tested |
| M2 | Build & Break core | 1–2 wk | Piece queue, placement, Bumper + Mirror in the sim |
| M3 | **First playable** | 2 wk | M3a: Endless with pieces playable over LAN · gate: $99? · M3b: TestFlight |
| M4 | Specials, abilities, more pieces | 2 wk | All blocks/pickups, abilities, Booster/Portal/Splitter, Golden Core |
| M5 | Target Core levels | 2–3 wk | Core, level format, tutorial 1–24, levelgen + bot, 100 levels, map |
| M6 | Meta & shop | 1–2 wk | Coins, cosmetics, settings, save export/import |
| M7 | Polish | 1–2 wk | Juice, audio, accessibility, perf on device |
| M8 | Store release + in-app purchases + Game Center | 3–4 wk (+14 days if Play) | App Store 1.0 with coin packs and a Supporter pack (ADR 0010) and Game Center leaderboards and achievements (ADR 0012); optional Google Play |
| M9 | Cloud backend + real rewarded ads (post-v1, plan only) | 3–4 wk | A small AWS backend on Parth's account (verified boards, cloud save) and Google AdMob rewarded ads, so the privacy label changes once; Game Center already shipped in M8 |
| M10 | Google TV (post-v1) | 2 wk | `tv` flavor, landscape layout, D-pad/gamepad, sideload + optional Play TV |

---

## M0 — Foundations
1. Public repo `bounceback`; these docs, a LICENSE (MIT at first; all rights reserved since 2026-12-10, ADR 0011), `PRIVACY.md` draft, `.nvmrc` (22).
2. Vite + TypeScript strict (`noUncheckedIndexedAccess`), path aliases, DOM-less `tsconfig.core.json`.
3. ESLint, Prettier, dependency-cruiser rules, Vitest + coverage, fast-check, Playwright, commitlint, release-please, Dependabot, actionlint, PR template, `tests-first` script.
4. Capacitor 8 init; `cap add ios` (SPM, works without a Mac) and commit `ios/`; Android project with the `phone` flavor (and an empty `tv` flavor stub).
5. `ci.yml`, `android.yml` (debug APK), `ios.yml` build-only (simulator), `nightly.yml` NAT-01/02.
6. `tools/gen-constants.ts` → `aimTable.generated.ts` (tests first: AIMT-*).

**DoD:** CI green; a "hello" screen runs in the desktop browser, in iPhone Safari over LAN, and on Android (a sideloaded APK, or the NAT-02 emulator launch in CI when no Android device is at hand); the iOS simulator build passes in CI.

## M1 — Core simulation (headless)
Test utilities → RNG (two streams) → vec/geometry → square contacts + seam smoothing → launch and aim validation → substep physics → landing → turn engine (squares, rings) → auto speed + recall → endless spawner (squares, heavy, rings) → snapshot/hash → GLD-01 → benchmark baseline → `pnpm sim` CLI.

**DoD:** all M1 tests green; coverage gates met; PRF-01..03 within budget.

## M2 — Build & Break core
Piece queue + bag (`rngPieces`; until M4 the bag holds only Bumper and Mirror, and M4 turns on the Booster/Portal/Splitter turn unlocks) → placement API and validation → overlay view → bumper contact → mirror contact → aim preview through tentative pieces → commit-on-fire → pieces advancing/leaving.

**DoD:** the M2 tests in Test Plan §6 green (PCE-01..05/11/13; PCE-06..10 come with M4 content, PCE-12 with M5 levels); property tests show no tunneling or speed drift with pieces present; aim preview matches the real shot with pieces (AIM-06 extended).

## M3 — First playable
### M3a — Playable over LAN ($0)
Platform adapters (native + web + fake) → save basics → layout (phone) → input devices → intents → aim + placement controllers → app FSM + loop → Pixi renderer (blocks, labels, balls, pieces, ghost placement, guide) → Preact screens (Home, Game HUD + piece tray, Pause, Endless results, Settings basics) → resume flow.

**DoD:** In iPhone Safari over the LAN dev server: Endless with Bumper/Mirror from start to loss; pause/resume; 60 fps with 100+ balls; E2E-01..04/06/08/10/11 green. **Play it for a week** and log feel issues in `docs/playtest-notes.md`.

### 💰 Decision gate: enroll in the Apple Developer Program ($99/yr)?
Yes if the LAN playtest week made you want it on your home screen. No → keep building M4+ over LAN and revisit later.

### M3b — TestFlight (after enrolling)
App Store Connect setup → certs repo + `match` → `ios.yml` release lane → first TestFlight build → native smoke checklist.

**DoD:** tagging produces a TestFlight build that runs on your iPhone; native smoke checklist passes.

## M4 — Specials, abilities, more pieces
Triangles → coins → lasers → bomb + chain → steel → cluster → moving → Booster → Portal pair → Splitter → Golden Core → abilities + meter + pre-run sheet → turbo → generator specials → bot v1 → GLD-05 (pieces replay, all piece types) → FX for each.

**DoD:** M4 tests green; BAL-01 within band (tune via the GDD first); GLD-02/04 committed.

## M5 — Target Core levels
Core entity + sink/lose rules → level format + parser (incl. `K`, pieces, portals) → off-board rows → stars → fixed level queues → tutorial levels 1–24 by hand → levelgen + bot (placement-aware) → generate 25–100 → level map UI → level results screen → unlocks.

**DoD:** 100 levels validated (BAL-02/03); E2E-05; tutorial playtested on device.

**Status 2026-12-06:** code done (core Core/levels, 24 tutorial levels, level bot + levelgen, levels 25–100, map, level results, unlocks; level progression ECO-01..04 pulled forward from M6). Remaining for the DoD: Parth's on-device tutorial playtest.

## M6 — Meta & shop
Economy (Endless coins, ECO-05..07; level progression already landed in M5) → cosmetics content → shop UI → full settings → export/import → reset → migrations framework + fixtures → privacy & credits screens.

**DoD:** SAV/ECO/UI tests green; shop themes join the theme catalog. (The four built-in themes and the Settings theme picker were pulled forward into M3 on 2026-12-06 at Parth's request.)

**Status 2026-12-06:** code done: Endless coins (ECO-07), Shop with 20 ball skins, 10 trails and 6 shop themes (ECO-05/06, UI-04/19), save v2 with the migrations framework and fixtures (SAV-05/11), export/import codes (SAV-07, fflate), reset with two confirmations (SAV-12, UI-06), Privacy and Credits pages (UI-23), accessible names and 44-pt targets (UI-07). Remaining: a look at the Shop on the phone. 2026-12-10: the Shop grew to 56 ball skins, 34 trails and 12 shop themes (COS-01/02, THM-01).

## M7 — Polish
Juice (GDD §11) with reduced-motion variants → SFX + ambient session → accessibility pass (VoiceOver labels, D-pad focus order on all menus) → device perf pass → visual baselines → icon (done early, 2026-12-06: "Bank Shot", REL-05) + launch screen → bundle audit.

**DoD:** PRF-04 logged; E2E-07 baselines; every NFR verified; two weeks of daily personal use with no blocking bugs.

**Status (2026-12-06):** code landed: GDD §11 juice gaps (bumper squash, Core implode, lose grey-out with a results finale), 12 synthesized SFX with a voice limiter and first-gesture unlock, VoiceOver fixes (HUD numbers, live turn line, star rating) with UI-29/30, automatic performance mode, Midnight launch screen (no white flash), E2E-07 baselines from CI, bundle audit (JS 254 KB gz of 400, total 263 KB gz of 1.5 MB; SFX ship as code, not files). Left for Parth on device: PRF-04 (≥ 58 fps in a 300-ball turn, `?debug=1` isn't in release builds, so judge smoothness and log it), the §5 device checklist with sound on (silent switch mutes it), VoiceOver walk-through, and the two weeks of daily play.

### Playtest fixes before M8 (2026-12-09)
Parth's notes after daily use of 0.7 (GDD changelog 2026-12-09): seam hits damage both blocks, a 3-way Splitter that adds a ball, stronger abilities that can be bought with coins, Continue for coins after an Endless loss, Endless Easy / Medium / Hard, a fine-aim bar with a Fire button, levels 101–200, and opt-in rewarded-ad hooks (ADR 0009, proposed; no ad network wired). Tests: PHY-07/18, PCE-10/15, ABL-01..08, TRN-15, END-01..04, SAV-15, ECO-08..10, FSM-06, ADS-01, INP-10, INT-08, UI-31..34, BAL-02/03, LVL-05. Left for Parth: play it on device (difficulty starts, prices, aim bar feel) and decide on ads.

### iPad layout (2026-12-10)
Parth asked for iPad support before M8 (a good part of the audience plays on tablets). The iOS app is universal: iPhone stays portrait, iPad turns to all four orientations and Split View / Stage Manager windows (GDD §10.4, Tech Spec §7.2). Bigger windows scale the UI (up to 1.3×); landscape uses a side control column beside a full-height board. Tests: LAY-05..08, E2E-19, REL-02. Left for Parth: try it on an iPad (or the iPad simulator in a CI build) in both orientations and in Split View. M8 now also needs 13-inch iPad screenshots.

### Fine aim and screen polish (2026-12-10)
Parth's notes after more 0.8 testing (GDD changelog 2026-12-10): the fine-aim bar was too slow, so it became a scrubber with speed-scaled gain, 0.1° taps and an angle readout; the Endless Run over screen, the Home difficulty switch (now draggable) and the Home stats strip were redesigned; the HUD shows coins with the coin icon; new saves start with 100 coins. Tests: INT-08/09, INP-11/12, ECO-11, UI-37..40. Left for Parth: feel the new aim bar on device. Follow-up the same day: Fredoka as the app font (UI-41); the pre-run ability sheet is gone, runs start with the last ability used and turn 1 can swap it in game, with ready/armed callouts on the ability button (RULE-ABL-01/06, UI-14/42); the loss grey-out clears after a Continue (FX-17); the Keep going card says "You have n". The Pause screen got the Run over card look (UI-43).

### Levels to 500 (2026-12-10)
Parth asked to take the levels up to 500 before M8. Levels 201–500 come in 12 themed chapters of 25 (GDD §9.2 RULE-LVL-10, Tech Spec §9 "Chapters"): each twists the mix (Steel, Bombs, Triangles, lasers, a single lane into the Core, Clusters) and always deals one piece, with slower size curves so late levels stay quick to validate. Levels 1–200 are byte-identical (BAL-05 pins them), so saves and stars carry over. `levelgen` now merges a `--from..--to` range into the committed files, and the nightly re-solve runs in three shards. Tests: LVL-05/10, BAL-02/03/05. Left for Parth: play a few levels from each chapter on device and say which twists are fun.

## M8 — Store release + in-app purchases + Game Center
Planned 2026-12-10 (thread "Plan M8 release and monetization"); Parth chose to sell coin packs and a Supporter pack at launch (ADR 0010). Game Center was pulled forward from M9 the same day (thread "Plan Game Center integration"): Parth chose to ship it in 1.0 and called Game Center on iOS a must (ADR 0012).

**Entry criteria:** the 2026-12-10 playtest polish round is on main and played on device; the iPad layout is on main (landed 2026-12-10, Release guide §2.4); M7's PRF-04 and daily use show no blockers.

**Parth, in App Store Connect (start now; banking and tax can take days):** accept the Paid Apps agreement, add bank and tax details, enroll in the App Store Small Business Program (15% instead of 30%), then create the five products (GDD §13) with prices, review screenshots and descriptions. For Game Center (about 1–2 hours, Release guide §4.2): turn on the capability for the App ID, approve one `ios-bootstrap` run that regenerates the provisioning profile, then create the four leaderboards and ten achievements (GDD §13) with the art from `pnpm brand:achievements`.

**Build (tests first):**
1. `Store` port + `FakeStore` → `meta/purchases.ts` (IAP-01..04) → save v6 (v5 took per-difficulty Endless runs; `purchases`, `daily`, `freeAbilities`, `gameCenter`, `achievementsPaid`; SAV-05 fixture) → native StoreKit 2 plugin (pinned in Tech Spec §11) → daily streak (`meta/daily.ts`, DLY-01..03, Home Daily reward card) → Shop Coins tab, Supporter card and bonus, Restore in Shop and Settings (UI) → E2E with `?teststore` → StoreKit sandbox test on TestFlight (buy, cancel, kill-mid-purchase, restore on a second device).
2. Game Center (ADR 0012, GC-01..07; achievement coins and a one-time 50-coin sign-in bonus, RULE-META-15/16): `GameCenter` port + `FakeGameCenter` → `meta/gameCenter.ts` (pure: what to submit and report for a save) → save v6 `gameCenter` played bests, left out of export, kept on import → app wiring (sign-in after Home, sync on sign-in, run end and level win) → Home trophy button, Settings row, Reset confirmation line, Settings › Privacy text matching `PRIVACY.md` (UI) → E2E with `?testgc` → local Swift plugin `GameCenter` (GameKit) + `App.entitlements` with `com.apple.developer.game-center` (REL check) → achievement art (`pnpm brand:achievements`, 1024×1024 PNGs drawn from SVG like the app icon) → Game Center sandbox test on TestFlight (sign in, post a run, see it on the board and in the Games app, earn an achievement).
3. Store listing: `pnpm store:shots` (Playwright, seeded scenes, CI fonts like E2E-07): iPhone 6.9" 1320×2868 and 6.3" 1206×2622, iPad 13" 2064×2752 (the app is universal); 5–6 captioned shots each. `fastlane/metadata/en-US`: name "Bounceback Core", a subtitle of ≤ 30 characters (the old "Build the bounce. Break the core." is 33), description, keywords, promo text, support URL (`SUPPORT.md`), privacy URL, copyright. STO-01/02 check lengths and image sizes.
4. App Store Connect: the age-rating questionnaire (Apple's 2025 system; expect 4+, "In-App Purchases" shown), App Privacy "Data Not Collected" (Game Center doesn't change it, ADR 0012; re-check at submission), review notes, products, leaderboards and achievements attached to the version.
5. `fastlane ios store` lane + `ios-store.yml` (environment `release`): `deliver` uploads metadata and screenshots and picks the build; Parth presses Submit for Review. Version 1.0.0 via release-please `release-as`.
6. README refresh for 1.0 (Parth, 2026-12-10): the README's text, GIFs and screenshots match exactly what ships. `pnpm store:shots` also writes the README stills and the gameplay/danger GIFs into `docs/media/` from the same seeded scenes (one capture pipeline for the store and the README, so they can't drift). Update the feature list (levels 1–500 in themed chapters, Endless difficulties, pieces, abilities, Shop with 56 balls, 34 trails and the themes, coin packs and Supporter pack, daily streak, music and the track picker, boot intro, Credits card, iPad, Game Center), the Status section (version 1.0.0, milestone table), and add the App Store link once live. STO-03 checks it.
7. **License and repo visibility: decided 2026-12-10.** Parth chose **all rights reserved** with the repo staying public (ADR 0011). Done before launch: `LICENSE`, `package.json` (`UNLICENSED`), README, Settings › Credits. Public repos keep free GitHub-hosted runners.
8. **IP check (2026-12-10):** shipped dependencies are MIT (Capacitor, PixiJS, Preact, fflate and their runtime deps) and the Fredoka font is OFL 1.1, all fine for a paid-for app. To do before 1.0: a generated third-party notices list (full MIT/ISC/OFL texts of everything bundled) shown in Settings › Credits › Licenses, because MIT requires the notice to ship with copies; A trademark screen (2026-12-10) found no live US mark for "Bounceback" covering games or software; Parth chose not to register one for launch (backlog). Art, icon, themes and sounds are original (drawn or synthesized in code); the yellow "Smiley" ball was renamed "Sunny Face" to stay clear of the Smiley® trademark (id `ball.smiley` unchanged, so saves keep it).
9. After approval: manual release with phased release on.

Optional, not on the critical path: Play Console + 14-day closed test → production (Play Billing would need its own plugin work).

**Status 2026-12-11:** M8 started (thread "Build M8 and App Store launch"); Parth has the App Store Connect steps (agreements, products, Game Center) as a checklist doc. Landed: save v6 with its migration, salvage, reset and export rules (SAV-05, SAV-21), the `Store` and `GameCenter` ports with `FakeStore` and `FakeGameCenter`, `meta/purchases.ts` (IAP-01..03, IAP-04 redeem, IAP-05), `meta/daily.ts` (DLY-01, DLY-02, DLY-04 caps) and `meta/gameCenter.ts` (GC-01..03, GC-06, GC-07). Then the app wiring: the Daily reward card on Home, the Free power-up chip and achievement coins with toasts (DLY-03, DLY-04, GC-06). Then the Shop Coins tab (UI-61, IAP-02/04 in the app) and the pack art (a pouch, bag, chest and vault, `pnpm brand:achievements`). Then Game Center in the app: sign-in once Home shows, the 50-coin bonus toast and sync after runs and level wins (`app/gameCenterSync.ts`, GC-04), Home's trophy button and the Settings › Game Center group (GC-05), and the web `?testgc` player for dev and E2E (GC-09, E2E-27). Then the Supporter ball and theme (Parth picked set B of three mock sets): Prism Opal and Gilded, owned only while Supporter is, with holo Shop cards, a Supporter badge and an Unlock button that leads to the Supporter card (COS-04, IAP-03/05, SAV-11, THM-01/04, UI-62). Then the native StoreKit 2 and GameKit plugins (local Swift, IAP-06, GC-08, REL-07, REL-11). Then the store listing (themed screenshots, banner, App Preview videos; STO-01..05) and the README refresh. All of it merged to main in PR 24 on 2026-12-11 and ships as version 1.0.0 (Parth chose 1.0.0 over 0.12.0 so the TestFlight build can be submitted as is; the App Store version page is renamed 1.0.0 to match). Next: the 1.0.0 TestFlight build, sandbox purchases and Game Center on device, then submission.

**DoD:** App Store 1.0 approved with all five products, four leaderboards and ten achievements approved; a TestFlight sandbox player posts an Endless score and earns an achievement; README and `docs/media` show the 1.0 build; a sandbox purchase, a restore and a crash-mid-purchase recovery verified on TestFlight (or a documented decision to stay on TestFlight).

### After 1.0: rewind a turn (2026-12-13)
Parth's idea (thread "Design paid undo for a turn"): pay coins to take back a bad shot. He picked concept A of three mocks (a ⟲ chip in the bottom bar with a confirm card, plus a ghost of the last shot) and the default rules: one turn back, 20/30/40/50/60 coins, five per run, Endless and Levels, the same future (seeded), also on the lose screens (GDD RULE-TURN-08, PRD FR-040). Tests: RWD-01..08. Ships in the first update after 1.0. Left for Parth: try it on device (chip placement on an iPhone SE, prices).

## M9 — Cloud backend + real rewarded ads (post-v1, plan only)
Added 2026-12-10 at Parth's request as "leaderboards and cloud". Later that day Game Center moved into M8 (ADR 0012), so M9 is now only the optional "full-stack" cloud piece on his own AWS account (the AWS row below), building on Game Center rather than replacing it (the old Hybrid option). Parth: "We can keep the AWS scaling stuff for later"; work for other platforms waits too. Placed before Google TV; Parth can swap the order. No code until it starts. If it needs our own sign-in, use Sign in with Apple or an anonymous id with a display name and preset avatars (ball skins), never passwords or photo uploads (ADR 0012).

| Option | How | Pros | Cons |
|---|---|---|---|
| **Game Center** (chosen for M8, ADR 0012) | Local Swift plugin: Endless best per difficulty, levels-cleared and star totals, a few achievements | Free, no server, Apple accounts and UI, quick (about a week) | iOS only (TV would need Play Games); little control over cheating; not much to learn on the backend side |
| **AWS on Parth's account** | Terraform (S3 state with native locking, ADR 0004's setup revived), GitHub OIDC deploys, API Gateway HTTP API → Lambda (Node, reusing `src/core`) → DynamoDB; identity from Sign in with Apple or an anonymous key with App Attest; AWS Budget alert | Real full-stack and cloud learning; **verified scores**: the deterministic core lets the server replay a run's seed and inputs and reject fakes; the same backend could add cloud save (fixes lost bought coins) and a daily-challenge board | The app starts making network calls (amends ADR 0007) and collects data (privacy label changes from "Data Not Collected", privacy policy, data deletion requests); ops and abuse work (names, rate limits); about $0–5 a month at small scale |
| **Hybrid** | Game Center boards first, AWS later for verified daily-challenge boards and cloud save | Ships fast, backend can grow | Two systems |

Alternatives to note at the time: CloudKit (Apple, free) for cloud save without our own server. Whatever is picked: offline play stays 100%; scores queue and upload later.

### Real rewarded ads (added 2026-12-10)
Parth chose to ship real ads **together with M9**, so the app's network use and privacy label change once, not twice. Until then the shipping app keeps the hooks only (no ad button; `?testads` in dev). Plan doc: "Bounceback: rewarded ads plan" (project docs). Proposed there, not yet confirmed by Parth:
- **Placements** (all opt-in, no banners or interstitials): Run over (as now, once per Run over), a **Free coins** card in Shop › Coins (5-minute cooldown), **Double today's daily reward** (once a day), and a **+25 for an ad** shortcut wherever a "Need n more" message appears.
- **Cap:** 8 ads a day shared by every placement (today 5, Run over only, RULE-META-06); +25 coins each. Supporter owners never see an ad (Supporter bonus instead).
- **Tracking:** non-personalised ads, no ATT prompt to start; Google's UMP consent form in the EU, UK and Switzerland.
- **Work:** Parth's AdMob account (payments, tax, ad units once the app is live; never tap his own live ads); a developer website for `app-ads.txt` (a free GitHub Pages page is enough; amends ADR 0007 for one static file); an MIT AdMob plugin behind the `Ads` port (Tech Spec §11); Info.plist AdMob id and SKAdNetwork ids; privacy label, `PRIVACY.md` and age rating updated; ADR 0009 to Accepted; new ADS tests first.

**DoD (draft):** an ADR for the backend; verified boards or cloud save live in a TestFlight build; privacy label and policy updated if any data leaves the device; rewarded ads live from AdMob with the agreed placements and cap.

## M10 — Google TV (post-v1)
Spike first: run the phone APK on a Google TV emulator and a real device if available; measure fps → TV layout (landscape panels, overscan) → key and gamepad devices (already behind intents) → TV focus styles → performance mode tuning → `tv` flavor manifest + banner → sideload → optional Play TV submission.

**DoD:** TV-01..08 green; NFR-14 met on target hardware; full game playable with only a D-pad remote.

---

## Backlog (P2; update the PRD before starting)
Levels 101–500 · Daily challenge seed · Hold slot for pieces · Weekly Game Center boards and friend challenges (App Store Connect only, plus ids in GDD §13) · Google Play Games for Android/TV · Shareable replay codes (seed + placements + aims) · Android tablets and foldables (the iPad layouts already cover their shapes) · Register the "Bounceback Core" trademark with the USPTO (software class, about $350; only if the game takes off or a copycat appears; not needed to publish)
