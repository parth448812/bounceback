# CLAUDE.md — working agreement for AI-assisted sessions on Bounceback

Read `docs/` before changing anything. The docs are the spec; code follows them.

## Non-negotiables
1. **Tests first.** Before writing production code for any catalog ID in `docs/06-TEST-PLAN.md`, write the test(s) with that ID in the name, run them, and confirm they fail. Commit `test(<scope>): <IDs>` before `feat(<scope>): <IDs>`.
2. **Docs before rule changes.** If a rule or number must change, update `docs/02-GAME-DESIGN.md` / `docs/03-TECH-SPEC.md` and the catalog entry first, in the same PR.
3. **Core purity.** `src/core/**` must not import DOM, `pixi.js`, `preact`, `platform`, `meta`, or `app`. No `Math.random`, `Date`, `performance.now`, or trig functions in core (see Tech Spec §1).
4. **No allocations in `tick()`.** Reuse pooled objects.
5. **No secrets** in the repo, ever. Use GitHub secrets / OIDC.
6. Don't add dependencies (or `pnpm-workspace.yaml` overrides) without noting them in Tech Spec §11. CI fails on high/critical `pnpm audit` advisories (SEC-02).
7. No network calls and no hosting. The web build is for dev/tests only (ADR 0007).
8. All input goes through intents (ADR 0008); never read raw pointer/key events outside `src/input/devices/`.

## Commands
```bash
pnpm dev            # Vite dev server (add --host for phone testing)
pnpm test           # unit + property + golden (Vitest)
pnpm test:watch
pnpm bench          # benchmarks (vitest bench)
pnpm perf           # PRF-01..03 budgets in plain Node (also asserted by tests/bench/perf.test.ts)
pnpm mutation       # Stryker mutation testing of src/core (nightly, report only; ~95 min)
pnpm e2e            # Playwright
pnpm e2e:update-visual           # rewrite E2E-07 baselines (Linux/CI fonts only; see CI/CD §3)
pnpm lint && pnpm typecheck && pnpm depcruise
pnpm audit --audit-level high   # same gate as the CI audit job
pnpm sim --seed 1 --turns 50     # headless run summary (from M1)
pnpm levelgen [--from a --to b] [--check]  # level pipeline: levels 25–500 + bot solutions (range merges into the committed files)
pnpm brand:icon                  # re-export the app icon from assets/brand/app-icon.svg (REL-05)
pnpm brand:achievements          # Game Center achievement + in-app purchase art (assets/brand/achievements, products)
pnpm notices [--check]           # rewrite the bundled licence notices after a dependency change (REL-10)
pnpm store:shots [scene…]        # App Store screenshots into fastlane/screenshots (STO-02; Release §4.3)
pnpm store:banner                # App Store product page Header + Search Results art into assets/brand/store (STO-04)
pnpm store:video [iphone|ipad]   # App Store App Preview videos + posters into assets/brand/previews (STO-05; ~10 min)
pnpm golden:update  # only with a documented reason
```

## Environment
- Primary dev machine: **Windows** (native, Git for Windows + PowerShell). Scripts must work on Windows and on Ubuntu CI: use Node scripts or cross-platform npm scripts, never bash-only scripts in `package.json`.
- Line endings are LF (`.gitattributes`); never commit CRLF in source or snapshots.
- Real-device checks: iPhone via `pnpm dev --host` over LAN; Google TV via `adb` sideload. No Android phone (use the emulator).
- Apple enrollment happens only after the M3a LAN playtest; until then, iOS CI runs build-only (simulator).

## Conventions
- TypeScript strict + `noUncheckedIndexedAccess`; no `any` (use `unknown` + guards).
- Colocated unit tests `*.test.ts`; test names start with the catalog ID.
- Conventional Commits; small PRs, one milestone task each. `main` is protected (CI/CD §4): every change goes through a squash-merged PR with green checks. No parentheses in the subject after the scope: commitlint reads `feat(x): a (b)` as scope `x): a (b` and fails the header (seen on the M6 push).
- Before picking new catalog IDs, fetch main and check the Test Plan: parallel threads push there too (M6 collided on FX-08 and UI-19).
- World units, not pixels, everywhere in core and input (see GDD §3).

## Current milestone
M7 — Polish: code landed 2026-12-06 (juice finale, synthesized SFX, VoiceOver pass, performance mode, launch screen, E2E-07 baselines); PRF-04 and two weeks of daily device use pending (M0–M2 done 2026-12-05; M3 and M4 shipped to TestFlight 2026-12-06; M5 tutorial playtest and M6 on-device look pending; update this line as milestones complete). Playtest fixes before M8 landed 2026-12-09 (seam hits, 3-way Splitter, stronger and buyable abilities, Continue, Endless difficulty, fine-aim bar, levels 101–200, ad hooks; ADR 0009 proposed). iPad layout landed 2026-12-10 (universal app, landscape side column, UI scale; GDD §10.4). M8 planned 2026-12-10: App Store 1.0 with in-app purchases (coin packs + Supporter pack, ADR 0010); see Roadmap M8. Polish 2026-12-10: speed-scaled fine-aim scrubber, redesigned Run over screen, draggable difficulty switch, Home stats chips, coin icon in the HUD, 100 starting coins. Then: Fredoka font; no pre-run ability picker (turn-1 swap chip, ability callouts); grey board cleared after a Continue. Levels 201–500 landed 2026-12-10 in 12 themed chapters (GDD §9.2 RULE-LVL-10); levels 1–200 are frozen (BAL-05; since the portal once-per-flight rule they are re-solved on their layouts, pars may rise, and level 167 was rebuilt). Endless runs are counted per difficulty (save v5) and the difficulty drag got a fluid feel (grab point, stretch, rubber band, flick). Cosmetics batch 2026-12-10: 16 more art balls (56 skins), 12 more trails (34), 6 more shop themes (12), GDD §11.1/§13. Sound and music 2026-12-10 (GDD §14): musical hits (dreamy chain), four theme sound packs, Bounce-back Core logo, startup chime, Orbit menu music, in-game Pulse music that builds with danger, Music/Sound volume sliders; audition renders live in the project files (`sound-samples/`). Game Center moved into M8 on 2026-12-10 (ADR 0012): four leaderboards and ten achievements in 1.0 (each pays its points in coins once; a one-time 50-coin sign-in bonus), Apple sign-in only (no accounts of our own); M9 is now the optional AWS cloud backend. Boot intro 2026-12-10 (GDD §10.1a): Ricochet Wordmark plays from first paint in static HTML/CSS and glides onto Home (`src/ui/boot-intro.css`, `src/ui/bootIntro.ts`). Deep QA pass 2026-12-10 (six tracks beyond CI): findings and fix status in `docs/10-QA-REPORT.md`; batches 1–9 are being fixed before the App Store release, and each fix updates its row there. Batch 11 (accessibility, layout, polish) landed 2026-12-10: VoiceOver aim slider, Settings › Text size (save field `textSize`, no version bump), wide iPad menus, idle menus request no frames, `?board=prf04` for PRF-04. QA batch 10 (economy) decided 2026-12-10: at most 5 bought ability uses per run, Endless pays floor(score/5) + 2 × pickups; for M8, at most 3 stored free power-ups (date hops accepted) and refunds take back what they gave (RULE-META-18). Credits redo 2026-12-11: Settings › Credits is a holographic "1 of 1" creator card (Parth's pick D of four mocks; drag to tilt via `input/devices/tilt.ts`, tap to flip, stats from the catalogs). Playtest fixes 2026-12-11 (GDD §14): the picked music track plays everywhere, runs included (Pulse is now a pick), music returns after another app's audio is paused (1 s native check, interrupted context resumed on taps), audio starts at launch when Sound or Music is on, and Resume run has an even gap above the Home tiles. M8 started 2026-12-11 (App Store Connect checklist with Parth): save v6 (purchases, daily streak, free power-ups, Game Center played bests, paid achievements), the `Store` and `GameCenter` ports with fakes, and the pure rules in `meta/purchases.ts`, `meta/daily.ts` and `meta/gameCenter.ts`; then the Daily reward card, Free power-up chip and achievement-coin toasts; then the Shop Coins tab and pack art (pouch, bag, chest, vault); then Game Center in the app, the Prism Opal ball and Gilded theme for Supporters, and the native StoreKit 2 and GameKit plugins; then the store listing (screenshots, banner, preview videos) and README. M8 merged to main 2026-12-11 (PR 24) and ships as 1.0.0; the TestFlight round and App Store submission are next. Orbit fix 2026-12-11 (UI-63): Home's orbits glitched after a while; menu loops now run on the boot intro's own clock, are pinned to their mount time (`pinLoops`), and spin on `transform` with `will-change`. Orbits play along 2026-12-11 (Parth's pick of concepts C + D): flick an orbit (`input/devices/orbitTouch.ts` → `orbitflick`), tap a ball (`orbittap`, pop + spark + light haptic), rings and Core on the music's beat (`Audio.beatClock()`), and, whenever a ball other than Classic is equipped, the orbit balls wear that skin and the equipped trail (Parth chose automatic, no setting) (`ui/orbitMotion.ts`, `components/BallPreview.tsx`). Rewind a turn 2026-12-13 (Parth's idea, concept A of three mocks, default rules): a paid ⟲ chip in the bottom bar takes back the last shot from turn 2 on, 20/30/40/50/60 coins, five per run, also on the lose screens, with a ghost of the last shot (GDD RULE-TURN-08, save `activeRewind`, RWD-01..08).
