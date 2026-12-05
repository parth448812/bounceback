# Bounceback

**Build the bounce. Break the core.** A portrait, one-thumb ricochet puzzle game for iPhone (Android and Google TV later).

Every turn you **build** first: place a piece (a bumper, mirror, portal, booster, or splitter) on the board. Then you **break**: aim and fire a volley of balls. In **Levels**, you're not clearing blocks; you're threading a ball into a hidden **Core** before the board crushes you. In **Endless**, you survive as long as you can.

Built to fill 2–20 minutes in a meeting or a line: silent by default, pause anywhere, resume exactly where you left off.

> **Status:** Planning complete, no implementation yet. Every rule is specified and every test cataloged *before* code is written (strict TDD).

## Tech at a glance
| Layer | Choice |
|---|---|
| Language | TypeScript (strict) |
| Simulation | Custom deterministic physics in a pure-TS `core` (no DOM; fully unit-tested; seeded RNG; no trig) |
| Rendering | PixiJS v8 (WebGL) |
| UI | Preact (DOM overlay, D-pad focus-navigable) |
| Input | Device → intent layer (touch, keyboard/D-pad, gamepad) |
| Native shell | Capacitor 8: iOS app; Android `phone` and `tv` flavors |
| Tests | Vitest, fast-check, Playwright (WebKit/Chromium) |
| CI/CD | GitHub Actions; iOS built and signed on free macOS runners with fastlane → TestFlight |
| Hosting | None. No website; zero network calls |

## Documentation
| Doc | Answers |
|---|---|
| [docs/00-GETTING-STARTED.md](docs/00-GETTING-STARTED.md) | **Start here:** Claude Project, Windows setup, GitHub, Claude Code |
| [docs/01-PRD.md](docs/01-PRD.md) | What, for whom, what counts as done |
| [docs/02-GAME-DESIGN.md](docs/02-GAME-DESIGN.md) | Exact rules, numbers, screens, TV controls |
| [docs/03-TECH-SPEC.md](docs/03-TECH-SPEC.md) | Algorithms, APIs, data models, save format |
| [docs/04-ARCHITECTURE.md](docs/04-ARCHITECTURE.md) | Modules, boundaries, flows, repo layout |
| [docs/05-CI-CD.md](docs/05-CI-CD.md) | Build pipelines, quality gates, secrets, dev loops |
| [docs/06-TEST-PLAN.md](docs/06-TEST-PLAN.md) | TDD workflow + full test catalog |
| [docs/07-RELEASE-AND-DISTRIBUTION.md](docs/07-RELEASE-AND-DISTRIBUTION.md) | TestFlight, App Store, Android sideload, Google Play, Google TV |
| [docs/08-ROADMAP.md](docs/08-ROADMAP.md) | Milestones M0–M9 and definitions of done |
| [docs/09-GAMEDEV-PRIMER.md](docs/09-GAMEDEV-PRIMER.md) | Game-dev, app-store, and TV concepts explained |
| [docs/adr/](docs/adr/) | Why each big decision was made |

## Costs
| Item | Cost | When |
|---|---|---|
| Development, public GitHub repo, Actions (incl. macOS runners) | $0 | Always |
| Playtesting on iPhone via your laptop's dev server (LAN) | $0 | Any time |
| Android phone / Google TV sideload | $0 | Any time |
| Apple Developer Program (TestFlight + App Store) | $99 / year | Only after LAN playtesting convinces you (after M3a) |
| Google Play (phone + TV) | $25 once | Optional |

## Commands (after M0)
```bash
corepack enable && pnpm install
pnpm dev            # desktop browser; add --host to open on your iPhone over Wi-Fi
pnpm test           # unit + property + golden
pnpm e2e            # Playwright
pnpm sim --seed 1 --turns 50   # headless run summary
pnpm perf           # tick/preview/heap budgets
```

## License
MIT (code). Third-party assets in `CREDITS.md`. Privacy policy: `PRIVACY.md` (the app collects no data).
