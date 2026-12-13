# Bounceback — Product Requirements Document (PRD)

| | |
|---|---|
| Owner | Parth Patel |
| Status | Approved for planning; implementation starts at M0 |
| Last updated | 2026-12-10 (in-app purchases at launch, ADR 0010) |
| Related | [Game Design](02-GAME-DESIGN.md) · [Tech Spec](03-TECH-SPEC.md) · [Test Plan](06-TEST-PLAN.md) |

---

## 1. Problem
I regularly have 2–20 minute gaps (passive meetings, lines, waiting rooms) and want a game on my iPhone 16 Pro Max that is:
- quick to pick up but deep enough to chase progress for weeks,
- one-handed, portrait, **silent**, and pausable at any instant without penalty,
- a real challenge, with no forced ads and no tracking (any ad is opt-in and rewarded, ADR 0009, proposed). Optional in-app purchases (coin packs and a Supporter pack, ADR 0010) never gate content: everything they buy can also be earned in play, and in-run help stays capped.

Games in this genre (Bricks N Balls, Block Blast) are ad-heavy and samey. Bounceback adds a puzzle layer: **place a piece, then shoot**, and in Levels **thread a ball into a hidden Core** instead of grinding every block down. It's also a portfolio project in a new domain: game dev, mobile release pipelines, and TDD on a simulation.

## 2. Goals
| ID | Goal | Measure |
|---|---|---|
| G1 | A game I want to open during dead time | ≥ 3 sessions/week for 4 consecutive weeks after M7 |
| G2 | Native-quality feel on iPhone 16 Pro Max | Stable 60 fps in a 300-ball turn; tap-to-fire latency < 50 ms; cold start < 2 s |
| G3 | Interruptible | Backgrounding at any moment, even if the OS kills the app, resumes at the start of the current turn |
| G4 | Minimal cost | $0 until the post-playtest decision to pay Apple $99/yr (after M3a); everything else $0 |
| G5 | Portfolio-quality engineering | Public repo with docs, ADRs, CI/CD to TestFlight, ≥ 95% line coverage on `core`, tests-first history |
| G6 | Learn the mobile release path | TestFlight at M3b (if enrolled); App Store submission at M8 |
| G7 | TV-ready architecture | Input and layout abstractions support Google TV without a rewrite (TV shipped post-v1, M10) |

## 3. Non-goals (v1)
- Any hosted web version (no website, no PWA). The web build exists only for local development and automated tests.
- Multiplayer, accounts of our own, our own leaderboard server, cloud save (an AWS backend and cloud save are a later milestone, M9 in the Roadmap). Game Center leaderboards and achievements **do** ship in v1 (FR-04C, ADR 0012): Apple's account, no account of ours.
- Forced ads (banners, interstitials), subscriptions, random paid rewards, and analytics/telemetry. The app makes **no network calls** of its own. Game Center scores and achievements go through Apple's GameKit (ADR 0012). In-app purchases go through Apple's StoreKit on the device (ADR 0010, accepted 2026-12-10), so the app still collects no data. Opt-in rewarded ads for coins are proposed (ADR 0009) and would be the only exception, behind the `Ads` platform port; until an ad network is wired, the shipping app shows no ad button.
- Landscape on phones (iPhone stays portrait; iPad turns to every orientation, §5).
- Licensed or recorded music: all sound and music is synthesized in code (GDD §14), muted by default.
- An in-game level editor.

## 4. Users and contexts
**Primary user:** me, on an iPhone 16 Pro Max, in short bursts. **Secondary (post-v1):** me on the couch with Google TV and its remote.

| Context | Implication |
|---|---|
| In a meeting | Sound and music off by default, nothing flashy, no timers, one thumb |
| Standing in line | Survives interruptions; instant resume |
| Longer waits | Endless and long level streaks |
| Offline | Everything bundled; works in airplane mode |
| Couch (TV, post-v1) | Landscape layout, D-pad remote, readable from 10 ft |

## 5. Platforms
| Platform | Priority | Delivery |
|---|---|---|
| iPhone (iOS 17+), best on Pro models | P0 | Capacitor app → TestFlight (M3b, if enrolled) → App Store (M8) |
| iPad (iPadOS 17+) | P0 (since 2026-12-10) | Same universal app: portrait stack or landscape side column, Split View / Stage Manager windows (GDD §10.4). Apple silicon Macs and Apple Vision Pro can run the iPad app unchanged if left enabled in App Store Connect |
| Android phones | P1 | Same app, Android `phone` flavor. Free APK sideload for testing; Google Play optional (M8) |
| Google TV / Android TV | P2 (post-v1, M10) | Android `tv` flavor: landscape, D-pad and gamepad |
| Desktop browser | Dev/test only | `pnpm dev` and Playwright; never deployed |

## 6. Functional requirements
**P0** = first playable (M3), **P1** = v1.0, **P2** = post-v1.

### 6.1 Core gameplay
| ID | Requirement | Pri |
|---|---|---|
| FR-001 | 9×12 board; blocks show integer HP and lose HP per ball hit | P0 |
| FR-002 | Drag-toward-target aiming with a guide to the first contact; release fires | P0 |
| FR-003 | Invalid angle (< 8°) or dragging below the launch line cancels | P0 |
| FR-004 | Balls launch in sequence and bounce off walls, ceiling, blocks | P0 |
| FR-005 | First regular ball to land sets the next launch point | P0 |
| FR-006 | After all balls return, everything advances one row; Endless spawns a new row | P0 |
| FR-007 | Lose when a lethal block (or the Core) reaches the bottom row | P0 |
| FR-008 | Danger warning: when a lethal block or the Core is one advance from the kill row, its cell, the bottom rows and the screen edges pulse red, a "Danger" banner shows, and a warning haptic plays | P0 |
| FR-009 | Auto speed-up and Recall (P0); fast-forward (P1) | P0/P1 |
| FR-010 | +1 ball rings | P0 |
| FR-011 | Coins, lasers, triangles, Bomb/Steel/Cluster/Moving blocks | P1 |
| FR-012 | Ability meter + Power Shot / Shockwave / Pierce; strong enough to matter (×3 damage, two rows, pierce for 2) and buyable with coins when the meter isn't full | P1 |
| FR-013 | Pause anytime; auto-pause on background | P0 |
| FR-014 | Deterministic simulation (same inputs ⇒ same result everywhere) | P0 |
| FR-015 | Satisfying feedback: pickups readable on the board (glow, idle motion, laser reach), and every trigger gets a burst, with shake and haptics for the strong ones (GDD §11) | P0 |

### 6.2 Build & Break (pieces)
| ID | Requirement | Pri |
|---|---|---|
| FR-020 | Piece queue (active + next 2) visible while planning | P0 |
| FR-021 | Tentative placement: drag onto an empty cell in rows 0–10 (Endless 1–10), move, rotate (mirror), or take back before firing; the aim guide reflects it live | P0 |
| FR-022 | Firing commits the placement and advances the queue; placing is optional | P0 |
| FR-023 | Bumper and Mirror pieces | P0 |
| FR-024 | Booster, Portal pair, Splitter pieces | P1 |
| FR-025 | Endless piece bag with turn-based unlocks; Levels use a fixed per-level queue | P0 (bag), P1 (levels) |

### 6.3 Modes and progression
| ID | Requirement | Pri |
|---|---|---|
| FR-030 | Endless: score = the turn number on which you lost (GDD RULE-END-03); personal best saved per difficulty | P0 |
| FR-036 | Endless difficulty Easy / Medium / Hard: Medium and Hard start further in with more balls and rows already on the board | P1 |
| FR-037 | Continue a lost Endless run for coins (bottom rows wiped), escalating price, three per run | P1 |
| FR-040 | Rewind a turn for coins: undo the last shot from turn 2 on (and from the lose screens), escalating price, five per run, with a ghost of the last shot | P1 |
| FR-038 | Fine-aim bar under the board with a Fire button for precise shots | P1 |
| FR-039 | A ball hitting the seam between two blocks damages both; the Splitter splits into three and adds a ball | P1 |
| FR-031 | Golden Core in Endless every 10th row | P1 |
| FR-032 | Levels — **Target Core**: win by sinking a ball into the level's Core; lose if crushed or the Core falls off | P1 |
| FR-033 | Level map, sequential unlocks, 1–3 stars by turns used | P1 |
| FR-034 | 24 hand-made tutorial levels + generated levels (500 at v1: 25–200 on the base curves, 201–500 in 12 themed chapters) | P1/P2 |
| FR-035 | Abilities unlock by level progress | P1 |

### 6.4 Meta and settings
| ID | Requirement | Pri |
|---|---|---|
| FR-040 | Coins from pickups, Golden Cores, stars, Endless runs (1 per 5 turns reached, and Endless pickups pay double) | P1 |
| FR-041 | Cosmetics-only shop (balls, trails, themes); coins are also spent in play on abilities and continues | P1 |
| FR-04A | In-app purchases (ADR 0010): four coin packs and a one-time Supporter pack in a Shop **Coins** tab, bought through StoreKit, coins granted exactly once per transaction, a refund takes back what it gave (GDD RULE-META-18), Restore Purchases in the Shop and Settings | P0 (M8) |
| FR-04B | Daily streak reward: a 7-day coin calendar claimed on the first open of each day, day 7 adds a free power-up, a missed day steps back one day, at most 3 free power-ups stored (GDD RULE-META-10) | P1 (M8) |
| FR-04C | Game Center on iPhone and iPad (ADR 0012): optional Apple sign-in at launch, four all-time leaderboards (Endless best per difficulty from runs played on the device, total stars) and ten achievements, synced on sign-in and after each run or level win; a Home trophy button and a Settings row when signed in; never blocks play. Each achievement pays its points in coins once (with or without Game Center) and the first sign-in pays a one-time 50-coin bonus (GDD §13 RULE-META-12..16) | P0 (M8) |
| FR-049 | Opt-in rewarded ads for coins (never forced), behind a platform port; shipping only once an ad network and privacy changes are approved (ADR 0009); scheduled for M9 with the cloud backend | P2 |
| FR-042 | Settings: sound, haptics, aim guide length, reduced motion, theme, left-handed HUD | P0 (sound, theme), P1 |
| FR-043 | Export/import save code; reset progress with double confirm | P1 |
| FR-044 | Privacy and credits screens: the in-app privacy text is the same as `PRIVACY.md` and links to it; Credits is an interactive "1 of 1" creator card of the developer and lists every bundled open-source licence | P1 |
| FR-045 | Polished, lively menus: animated Core home screen and smooth animated transitions between every screen (off with Reduced motion) | P1 |
| FR-046 | Lively level map in the Core home's style: themed block nodes, glowing progress trail, mini-Core current level with its title, star total and progress bar (motion off with Reduced motion) | P1 |
| FR-047 | First-time tours: a spotlight tour of Home (Core/Endless, Levels, Shop, Settings) on the first app open and an in-game coach for dragging pieces, aiming and the ability on the first run; shown once, replayable from Settings, skippable | P1 |
| FR-048 | Every button visibly reacts to a press (press-and-spring); Levels, Shop and Settings are labelled and easy to find on Home; the piece tray names the active piece and shows how to use it | P1 |

### 6.5 Persistence and lifecycle
| ID | Requirement | Pri |
|---|---|---|
| FR-050 | Auto-save (debounced) and immediate save on background | P0 |
| FR-051 | Turn-start run snapshot; "Resume run" on relaunch | P0 |
| FR-052 | Versioned saves with migrations and a backup copy; never crash on bad data | P0 |

### 6.6 Distribution and platforms
| ID | Requirement | Pri |
|---|---|---|
| FR-060 | iOS app built and signed in CI without a Mac; uploaded to TestFlight on tag | P0 (at M3b, after enrolling) |
| FR-061 | Android `phone` APK/AAB built in CI; debug APK downloadable for sideloading | P1 |
| FR-062 | Native haptics, ambient audio session, safe areas | P0 |
| FR-063 | Input via intents: touch, keyboard/D-pad, and gamepad all drive the same actions | P0 (touch + keyboard), P2 (gamepad) |
| FR-064 | Google TV flavor: landscape layout without bars, fully D-pad navigable, leanback launcher + banner | P2 |
| FR-065 | Privacy policy published as `PRIVACY.md` and support page as `SUPPORT.md` in the public repo (store requirements); the iOS app ships a privacy manifest (`PrivacyInfo.xcprivacy`) | P1 |
| FR-066 | A branded boot intro (Ricochet Wordmark) plays from the first frame while the game loads and glides into Home with no visible seam and at most ~1.4 s of intro before Home; reduced to a fade with Reduced motion (GDD §10.1a) | P1 |

## 7. Non-functional requirements
| ID | Category | Requirement |
|---|---|---|
| NFR-01 | Performance | 60 fps on iPhone 12+ with 300 balls + 70 blocks + 9 pieces + particles; ball motion interpolated between ticks so flight looks smooth at 60 and 120 Hz |
| NFR-02 | Performance | `tick()` (300 balls, 70 blocks, 9 pieces) ≤ 0.6 ms median in Node on CI |
| NFR-03 | Startup | On iPhone 12: the boot intro's first frame ≤ 0.5 s after launch (it is static HTML/CSS, GDD §10.1a), and Home interactive ≤ 2.5 s. The intro itself takes 1.97 s from navigation, so "Home in 2 s" was not reachable with it (QA-T5-02); measure both on device |
| NFR-04 | Size | Web bundle ≤ 1.5 MB gzipped (JS ≤ 400 KB); iOS app download ≤ 15 MB |
| NFR-05 | Offline | 100% playable offline; the app makes no network requests of its own (StoreKit talks to Apple only while buying or restoring) |
| NFR-06 | Battery | No rendering while paused or on menus |
| NFR-07 | Reliability | Zero unhandled errors in E2E; invariant violations recover to the last snapshot |
| NFR-08 | Accessibility | Tap targets ≥ 44 pt; HP always shown as a number; pieces distinguished by shape, not only color; reduced motion; VoiceOver labels on menus; full D-pad navigation of menus |
| NFR-09 | Privacy | Collects nothing. App Store label "Data Not Collected" (in-app purchases don't change it, ADR 0010); Play Data safety "No data collected" |
| NFR-10 | Security | CSP in the app shell; no secrets in the repo; signing material only in encrypted CI secrets / private certs repo |
| NFR-11 | Quality | `core` ≥ 95% lines / 90% branches; global ≥ 85% lines; tests written first |
| NFR-12 | Cost | $0 beyond the Apple membership (and the optional $25 Google fee) |
| NFR-13 | Maintainability | Module boundaries enforced in CI |
| NFR-14 | TV (P2) | ≥ 50 fps on a Chromecast with Google TV-class device in performance mode; all text ≥ 24 px at 1080p |

## 8. User stories (first playable)
1. In a meeting, I tap the icon and I'm on Home in under 2 s, silent.
2. I tap **Endless**. A Bumper sits in my tray; I drag it next to a tall block, aim so the guide banks off it, and fire.
3. A long turn speeds up by itself; I tap **Recall** when I'm done watching.
4. I get pulled away, swipe home, come back later, and tap **Resume**. I'm at the start of that turn.
5. A block reaches the bottom: I see my score and best and can play again with one tap.

## 9. Release phases
| Phase | Milestones | Outcome | Cost |
|---|---|---|---|
| Foundations | M0 | Repo, CI, iOS + Android build pipelines (unsigned) | $0 |
| Core | M1–M2 | Simulation incl. pieces, fully tested, headless | $0 |
| First playable | M3 | M3a: Endless over LAN on iPhone ($0) → decision → M3b: TestFlight | **$99/yr if approved** |
| Content | M4–M6 | Specials, Target Core levels, meta | — |
| Polish | M7 | Audio, accessibility, perf, remaining juice (the core juice pass landed early; the rest, synthesized SFX and the VoiceOver pass landed 2026-12-06) | — |
| Store | M8 | App Store submission with in-app purchases and Game Center; optional Google Play | +$25 optional |
| Cloud | M9 (later) | Our own AWS backend: verified boards, cloud save (needs our own sign-in then) | ~$0–5/month |
| TV | M10 (post-v1) | Google TV flavor | — |

You can delay the $99 by playtesting through the LAN dev server in iPhone Safari (see Release §1) until you want the real app.

## 10. Risks
| ID | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R1 | iOS WKWebView renders at 60 Hz | High | Low | Fixed 120 Hz sim decoupled from rendering; target 60 fps |
| R2 | App Review Guideline 4.2 (minimum functionality) for web-tech apps | Medium | High | All content bundled, offline, native haptics/audio session/lifecycle, substantial original game |
| R3 | No Mac makes iOS debugging/signing harder | High | Medium | CI macOS runners + fastlane match; most debugging in desktop browser + LAN Safari with Eruda |
| R4 | Piece mechanics make physics edge cases worse (mirror ends, portals into blocks, splitter explosions) | Medium | High | Property tests for every piece; portal exits only on empty cells; splitter can't chain; hard turn cap |
| R5 | Bot can't validate Target Core levels fast enough | Medium | Medium | Early exit on sink, worker threads, candidate-cell pruning; nightly only |
| R6 | Google Play personal accounts need 12 testers × 14 days | Certain | Low | Play is optional; free APK sideload covers personal phone/TV use |
| R7 | Google TV hardware is weak; WebView perf | Medium | Medium | Performance mode, resolution 1, particle cap; measure in M10 before committing |
| R8 | Google Play TV quality review rejects the TV build | Medium | Low | Follow TV checklist (landscape without bars, D-pad, banner, no touch requirement); sideload works regardless |
| R9 | Scope creep from new mechanics | Medium | Medium | P0/P1/P2 tags; doc change before any new rule |
| R10 | "Bounceback" name taken on stores | High | Low | Display name variant; final name decided at M8 |
| R11 | Fake Game Center scores (jailbreak or edited saves) | Medium | Low | Endless boards only take runs played on the device (export codes can't carry them); delete fakes in App Store Connect; server-verified boards later (M9) |

## 11. Open questions
| # | Question | Default |
|---|---|---|
| Q1 | Public repo? (Needed for free macOS CI.) | Yes |
| Q2 | Bundle ID | `com.parthpatel.bounceback` |
| Q3 | Final name (candidates: "Bounceback", "Corebreaker", "Ricochet Architect") | **Decided:** codename "Bounceback" until M8 |
| Q4 | Test devices | **Answered:** Google TV (free adb sideload) + Windows PC for development; no Android phone (emulator for phone checks) |
| Q5 | Ship to Google Play in v1? | No (sideload only) |

## 12. Acceptance (v1.0)
All P0 + P1 requirements implemented with passing catalog tests; all NFRs measured on device (`docs/perf-log.md`); TestFlight build in daily use; App Store submission made (or a documented decision to stay on TestFlight).
