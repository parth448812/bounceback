<div align="center">

<img src="docs/media/hero.png" alt="Bounceback: the Core home screen, an aimed shot, and balls in flight" width="100%">

# Bounceback

**Build the bounce. Break the core.**

A portrait, one-thumb ricochet puzzle game for iPhone (Android and Google TV later).

[![ci](https://github.com/parth448812/bounceback/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/parth448812/bounceback/actions/workflows/ci.yml)
[![ios](https://github.com/parth448812/bounceback/actions/workflows/ios.yml/badge.svg?branch=main)](https://github.com/parth448812/bounceback/actions/workflows/ios.yml)
[![android](https://github.com/parth448812/bounceback/actions/workflows/android.yml/badge.svg?branch=main)](https://github.com/parth448812/bounceback/actions/workflows/android.yml)
[![nightly](https://github.com/parth448812/bounceback/actions/workflows/nightly.yml/badge.svg)](https://github.com/parth448812/bounceback/actions/workflows/nightly.yml)
[![release](https://img.shields.io/github/v/release/parth448812/bounceback?sort=semver&label=release)](CHANGELOG.md)
[![license: all rights reserved](https://img.shields.io/badge/license-all%20rights%20reserved-lightgrey.svg)](LICENSE)

[How it plays](#how-it-plays) · [Features](#features) · [Themes](#four-themes) · [Run it locally](#run-it-locally) · [Status](#status) · [Docs](#documentation)

</div>

---

## How it plays

<table>
<tr>
<td width="340" valign="top">
<img src="docs/media/gameplay.gif" alt="One turn: drag a Bumper onto the board, sweep the aim, release, and the volley ricochets through the blocks" width="320">
</td>
<td valign="top">

Every turn has two moves.

**1. Build.** Drag the active piece from the tray onto the board: a **Bumper**, **Mirror**, **Booster**, **Portal** pair, or **Splitter**. Tap a placed mirror to flip it. Changed your mind? Drag it back to the tray.

**2. Break.** Drag anywhere to aim. The guide shows the first bounces, including off the piece you just placed. Let go and the whole volley fires from the launch point, one ball after another. For a precise shot, drag the **Fine aim** bar under the board to nudge the angle a tenth of a degree at a time, then tap **Fire**.

Every hit knocks 1 off a block's number (a ball that lands right in the gap between two blocks hits both). At 0 it breaks. Grab **+1 rings** for more balls, **coins** for later, and **lasers** that sweep a whole row or column.

When the last ball lands, the board drops one row and a new row appears at the top. If a block reaches the bottom row, the run is over, unless you spend coins to **Continue** (the bottom rows are cleared). Your score is the turn you reach. Endless comes in **Easy**, **Medium** and **Hard**: the harder ones start further in, with more balls and a board already filling up.

The same placement and angle from the same state always give the same result. No hidden dice roll mid-shot.

</td>
</tr>
</table>

<table>
<tr>
<td align="center" width="25%"><img src="docs/media/home.png" alt="Home screen: a pulsing Core you tap to play" width="200"><br><sub><b>Tap the Core to play.</b><br>Balls orbit it; tap the floating blocks for fun.</sub></td>
<td align="center" width="25%"><img src="docs/media/aim.png" alt="Aiming: a placed Bumper and the dotted aim guide" width="200"><br><sub><b>Place, then aim.</b><br>The guide previews the shot through your pieces.</sub></td>
<td align="center" width="25%"><img src="docs/media/fly.png" alt="A volley of balls ricocheting off a bumper" width="200"><br><sub><b>Fire the volley.</b><br>Fast-forward, or Recall to end the turn early.</sub></td>
<td align="center" width="25%"><img src="docs/media/danger.gif" alt="Danger warning: the bottom row and board edge pulse red" width="200"><br><sub><b>Danger!</b><br>The board pulses (and your phone buzzes) when a block is one row from the end.</sub></td>
</tr>
</table>

## Features

**Pieces** (unlock as an Endless run goes on)

| Piece | What it does | Unlocks |
|---|---|---|
| Bumper | A round post; balls bounce off it | Turn 1 |
| Mirror | A diagonal wall; tap to flip `/` ↔ `\` | Turn 1 |
| Booster | Balls passing through deal +1 damage for the rest of their flight | Turn 8 |
| Portal | Enter one cell, come out of another with the same velocity | Turn 15 |
| Splitter | Each ball through it splits into three, and it adds a ball to your count each turn it's used | Turn 25 |

**Blocks and pickups.** Squares, 45° triangles, Bombs that chain, Steel that can't be broken, Clusters that burst into bonus balls, and Moving blocks that slide each turn. Pickups include +1 rings, coins, H/V/X lasers, and a Golden Core every 10 turns.

**Levels.** 500 Target Core levels on a winding map: 24 hand-made tutorial levels (each teaching one idea) and 476 generated ones, every one checked winnable by a bot. From level 201 they come in 12 themed chapters (Steel Maze, Bomb Field, Prism, Laser Grid, Lockdown, Swarm and harder repeats), each with its own twist and signature piece. Sink the hidden Core in as few turns as you can for up to three stars; each clear unlocks the next level and pays coins for new stars.

**Abilities.** Deal damage to fill the meter ring, then spend it, or buy a use with coins when you can't wait. Power Shot (triple damage on the next shot) is available from the start. Shockwave (clears the two lowest rows) unlocks when you clear level 10, Pierce (balls punch through blocks for 2 damage) at level 30.

**Shop.** Coins come from pickups, Golden Cores, level stars and Endless runs (one coin per 5 turns reached, and pickups pay double in Endless). Spend them on 56 ball skins (36 illustrated, like Yin Yang, Star Blade, Chakram and Black Hole, most spinning), 34 trails (24 shaped: flames, petals, paw prints, music notes, coins, lightning and more) and 12 extra themes (including Synthwave with neon pieces). Shop items are cosmetics only; in a run, coins can also buy an ability use or a Continue.

<img src="docs/media/shop.png" alt="The Shop: ball skins, trails, and themes" width="100%">

**Made for a few spare minutes.**
- One thumb, portrait. Pause anywhere. Every turn is a checkpoint, so closing the app and coming back resumes exactly where you were.
- Silent by default. Haptics are on, and you can turn them off.
- Reduced motion, a short or long aim guide, and a left-handed HUD.
- No account, no ads, no network calls. The app collects no data ([PRIVACY.md](PRIVACY.md)). Opt-in rewarded ads for coins are under consideration ([ADR 0009](docs/adr/0009-opt-in-rewarded-ads.md)); nothing plays unless you tap it.
- Back up your progress as a text code (Settings › Export save) and import it on another device.

**Built to play on a TV later.** All input goes through one intent layer, so touch, keyboard, D-pad and gamepad drive the same game ([ADR 0008](docs/adr/0008-input-intents-tv-ready.md)).

## Themes

Four free themes; pick one in **Settings**. Six more (Deep Sea, Lagoon, Ember, Peach, Nebula, Lilac) are in the **Shop**. Every theme restyles both the board and the menus.

<img src="docs/media/themes.png" alt="The same board in Midnight, Sage, Sand and Origami Dusk" width="100%">

| Theme | Feel |
|---|---|
| **Midnight** (default) | Deep navy with a warm amber accent |
| **Sage** | Soft green on cream |
| **Sand** | Warm terracotta on sand |
| **Origami Dusk** | Folded-paper blocks under a purple-to-sunset sky |

## Run it locally

You need **Node 22.12+** and **pnpm** (through Corepack). Everything works the same in PowerShell on Windows and in a Linux or macOS shell.

```bash
git clone https://github.com/parth448812/bounceback.git
cd bounceback
corepack enable        # on Windows, run this once in an admin terminal
pnpm install
pnpm dev               # open the printed URL in a desktop browser
```

**Play on your iPhone over Wi-Fi:** run `pnpm dev --host`, then open the "Network" URL in Safari on the phone (same Wi-Fi). If Windows asks, allow Node through the firewall on private networks.

On desktop, drag with the mouse, or play with the keyboard: Left/Right to aim, Up to place the piece (arrows move it, Enter drops it), Enter or Space to fire, Esc to pause.

### Tests and checks

| Command | What it runs |
|---|---|
| `pnpm test` | Unit, property (fast-check) and golden replay tests (Vitest) |
| `pnpm test:watch` | The same, in watch mode |
| `pnpm e2e` | Playwright end-to-end tests (builds the E2E bundle first) |
| `pnpm lint && pnpm typecheck && pnpm depcruise` | ESLint + Prettier, TypeScript project build, module boundary rules |
| `pnpm perf` | Tick, aim preview and heap budgets in plain Node |
| `pnpm sim --seed 1 --turns 50` | A headless run with a summary |
| `pnpm balance --seeds 20` | Bot survival stats across seeds |
| `pnpm levelgen [--from a] [--to b] [--check]` | Regenerate levels 25–500 (or a range) and the bot's solutions (about 9 minutes for 25–200 and about 28 minutes for 201–500 on 4 cores) |
| `pnpm brand:icon` | Re-export the app icon PNGs from `assets/brand/app-icon.svg` |
| `pnpm build` | Release web bundle in `dist/` (Capacitor copies it into the native apps) |

The project is strict test-first: every rule in the design doc has an ID, and every test name starts with the ID it proves. See the [Test Plan](docs/06-TEST-PLAN.md).

## Tech stack

| Layer | Choice |
|---|---|
| Language | TypeScript (strict, `noUncheckedIndexedAccess`) |
| Simulation | Custom deterministic physics in a pure-TS `src/core` (no DOM, seeded RNG, no trig, no allocations per tick, 120 Hz fixed step) |
| Rendering | PixiJS v8 (WebGL), with render interpolation for smooth balls |
| UI | Preact DOM overlay, focus-navigable for remotes |
| Input | Devices → intents (touch, keyboard, D-pad, gamepad) |
| Native shell | Capacitor 8: iOS app; Android `phone` and `tv` flavors |
| Tests | Vitest, fast-check, golden replays, Playwright |
| CI/CD | GitHub Actions; iOS is built and signed on hosted macOS runners with fastlane and shipped to TestFlight; release-please versions each release |
| Hosting | None. No website and no network calls ([ADR 0007](docs/adr/0007-native-only-no-hosting.md)) |

```
src/
  core/      deterministic rules and physics (pure TS, fully unit-tested)
  input/     devices → intents, aim and placement controllers
  render/    PixiJS board, pieces, balls, effects
  ui/        Preact screens: Home, Game, Pause, Settings, Results
  app/       screen state machine, game loop, session, haptics
  meta/      save data (versioned, with backup)
  content/   themes
  platform/  web / native / fake adapters (storage, haptics, clock)
tools/       sim, bot, balance, perf, golden and constant generators
e2e/         Playwright specs
```

## Status

Version **0.3.0** ([changelog](CHANGELOG.md)). Endless mode is playable on iPhone through TestFlight; Levels land in the next build.

| Milestone | Scope | Status |
|---|---|---|
| M0 Foundations | Repo, tooling, CI, unsigned iOS and Android builds | ✅ Done |
| M1 Core simulation | Endless rules, headless and fully tested | ✅ Done |
| M2 Build & Break core | Piece queue, placement, Bumper and Mirror | ✅ Done |
| M3 First playable | Playable over LAN, then TestFlight | ✅ Playable (on TestFlight) |
| M4 Specials | All blocks and pickups, abilities, Booster / Portal / Splitter | ✅ Built (balance tuning after playtests) |
| M5 Target Core levels | Hidden Core levels, tutorial, level generator, 100 levels (200 since 2026-12-09, 500 in 12 chapters since 2026-12-10), map | ✅ Built (tutorial playtest on device pending) |
| M6 Meta & shop | Coins, cosmetics, save export/import | ✅ Built |
| M7 Polish | Audio, accessibility, on-device performance | ✅ Built (device perf check and daily use pending) |
| M8 Store release | App Store 1.0 with coin packs, Supporter pack, daily streak and Game Center leaderboards and achievements | Planned |
| M9 Cloud backend | A small AWS backend (verified boards, cloud save) | Planned (after v1) |
| M10 Google TV | Landscape layout, D-pad and gamepad, sideload | Planned (after v1) |

Between releases there were also playtest-driven additions: the four themes, the animated Core home screen, the danger warning, smoother ball motion, and (before M8) seam hits, a 3-way Splitter, stronger buyable abilities, Continue, Endless difficulty, the fine-aim bar and levels 101–200; then levels 201–500 in themed chapters. Full plan: [Roadmap](docs/08-ROADMAP.md).

## Documentation

The docs are the spec. Code follows them.

| Doc | Answers |
|---|---|
| [00 Getting started](docs/00-GETTING-STARTED.md) | Windows setup, GitHub, working with Claude Code |
| [01 PRD](docs/01-PRD.md) | What, for whom, and what counts as done |
| [02 Game design](docs/02-GAME-DESIGN.md) | Exact rules, numbers, screens, themes, TV controls |
| [03 Tech spec](docs/03-TECH-SPEC.md) | Algorithms, APIs, data models, save format |
| [04 Architecture](docs/04-ARCHITECTURE.md) | Modules, boundaries, flows, repo layout |
| [05 CI/CD](docs/05-CI-CD.md) | Pipelines, quality gates, secrets, supply-chain security |
| [06 Test plan](docs/06-TEST-PLAN.md) | TDD workflow and the full test catalog |
| [07 Release & distribution](docs/07-RELEASE-AND-DISTRIBUTION.md) | TestFlight, App Store, Android sideload, Google Play, Google TV |
| [08 Roadmap](docs/08-ROADMAP.md) | Milestones M0 to M10 and their definitions of done |
| [09 Game-dev primer](docs/09-GAMEDEV-PRIMER.md) | Game-dev, app-store and TV concepts explained |
| [10 QA report](docs/10-QA-REPORT.md) | Deep QA pass beyond CI (2026-12-10): findings and fix status |
| [ADRs](docs/adr/) | Why each big decision was made |
| [Playtest notes](docs/playtest-notes.md) · [Perf log](docs/perf-log.md) | What players said and how fast it runs |

Contributing with an AI assistant? Read [CLAUDE.md](CLAUDE.md) first.

## License

All rights reserved ([LICENSE](LICENSE)): the code is public to read, not to reuse or republish. Commits before 2026-12-10 were MIT and stay MIT for those copies. The Fredoka font is under the SIL Open Font License. Privacy policy: [PRIVACY.md](PRIVACY.md). The app collects no data. Found a security problem? See [SECURITY.md](SECURITY.md).
