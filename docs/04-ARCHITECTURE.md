# Bounceback — Architecture

## 1. Big picture
```mermaid
flowchart TB
  subgraph App["Native app (Capacitor 8): iOS WKWebView / Android WebView"]
    UI["ui/: Preact screens (DOM, focus-navigable)"]
    APPL["app/: bootstrap, FSM, game loop"]
    INPUT["input/: devices → intents → aim & placement controllers"]
    RENDER["render/: PixiJS scene, FX, layout (phone stack/side | tv)"]
    CORE["core/: deterministic simulation (pure TS)"]
    META["meta/: save, economy, progression"]
    CONTENT["content/: levels.json, cosmetics, themes"]
    PLATFORM["platform/: storage, audio, haptics, lifecycle, rewarded ads, store, Game Center (native | web-dev | fake)"]
  end
  UI --> APPL
  APPL --> CORE & RENDER & INPUT & META & PLATFORM
  INPUT --> CORE
  RENDER -->|reads state, consumes events| CORE
  META --> CORE & PLATFORM
  CORE --> CONTENT
  META --> CONTENT

  subgraph GH["GitHub (public repo)"]
    GHA["Actions: ci · ios · android · nightly · release-please"]
  end
  GHA -->|"fastlane + ASC API key"| TF["TestFlight / App Store"]
  GHA -->|"signed AAB (optional)"| GP["Google Play (phone, TV)"]
  GHA -->|"debug APK artifact"| SIDE["Sideload: Android phone / Google TV"]
```
No backend and no hosting. The app makes zero network requests.

## 2. Module boundaries (dependency-cruiser in CI)
| Module | May import | Must NOT import |
|---|---|---|
| `core/` | `core/` only | DOM, `pixi.js`, `preact`, `@capacitor/*`, `platform/`, `meta/`, `app/`, `input/` |
| `content/` | `core/` types | everything else |
| `meta/` | `core/`, `content/`, `platform/` interfaces | `render/`, `ui/`, `pixi.js` |
| `platform/` | `@capacitor/*`, browser APIs | `core/` internals, `render/`, `ui/` |
| `input/` | `core/` (types, `isValidAim`, `AIM_TABLE`), `render/layout` (pure functions) | `ui/`, `pixi.js` |
| `render/` | `core/` (read-only), `pixi.js`, `content/` | `meta/`, `ui/`, `platform/` |
| `ui/` | `app/` public API, `meta/` selectors, `content/` | `core/` internals, `pixi.js` |
| `app/` | everything | — |

`core/` also compiles under `tsconfig.core.json` (`lib: ["ES2022"]`, no DOM), so any DOM use fails typecheck.

## 3. Runtime flows
### 3.1 Boot
The page paints the Ricochet Wordmark intro (GDD §10.1a) from static HTML and CSS before any script runs; boot then proceeds underneath it.
```mermaid
sequenceDiagram
  participant M as main.ts
  participant P as platform
  participant S as meta/save
  participant R as render
  participant U as ui
  M->>P: native or web-dev adapters; formFactor (phone | tv)
  M->>S: load (primary → backup → defaults, migrate)
  M->>R: init Pixi (WebGL), BitmapFont, textures, layout(formFactor)
  M->>U: mount Preact root; FSM → HOME
  M->>U: finishIntro: the CSS boot intro (index.html, playing since first paint) glides onto Home and is removed
  Note over M: lifecycle hooks: background ⇒ pause + save
```

### 3.2 One turn (plan → shoot)
```mermaid
sequenceDiagram
  participant D as Device (touch / D-pad / gamepad)
  participant I as input (intents)
  participant C as core Run
  participant R as render
  participant L as loop
  D->>I: drag piece / cursor move
  I->>C: setPlacement(p)   (tentative)
  I->>C: aimPreview(dir)   (pure, sees tentative piece)
  I->>R: ghost piece + guide
  D->>I: release / Select
  I->>C: fire(dir)          (commits piece, queue advances)
  loop each frame while RESOLVING
    L->>C: tick() × n (≤ 16)
    L->>C: drainEvents
    L->>R: consume + draw
  end
  C-->>L: AIMING (turnEnded) → snapshot → save   |  WON (coreSunk)  |  LOST
```

## 4. Repository layout
```
bounceback/
├── README.md  CLAUDE.md  PRIVACY.md  SECURITY.md  CREDITS.md  LICENSE
├── docs/                           # planning set + perf-log.md, playtest-notes.md
├── index.html  capacitor.config.ts  vite.config.ts
├── src/
│   ├── main.ts
│   ├── core/
│   │   ├── balance.ts  index.ts  events.ts  rng.ts  hash.ts  snapshot.ts  aimTable.generated.ts
│   │   ├── math/vec2.ts  math/geometry.ts
│   │   ├── physics/contact.ts  physics/substep.ts  physics/triggers.ts  physics/launch.ts
│   │   ├── board/grid.ts  board/overlay.ts  board/codes.ts  board/spawn.ts  board/moving.ts  board/explosions.ts
│   │   ├── pieces/queue.ts  pieces/placement.ts
│   │   ├── turn/run.ts  turn/endTurn.ts  turn/speed.ts  turn/aimPreview.ts
│   │   └── abilities.ts
│   ├── content/levels/levels.json  content/levels/tutorial.ts  content/levels/chapters.ts  content/levels/index.ts  content/cosmetics.ts  content/themes.ts  content/menuMusic.ts (menu tracks: names, vibes, sleeve art)
│   ├── meta/save.ts  meta/migrations.ts  meta/exportCode.ts  meta/economy.ts  meta/progression.ts  meta/fixtures/save.vN(.expected).json
│   ├── platform/types.ts  platform/native.ts  platform/web.ts  platform/webAudio.ts (audio engine)  platform/instruments.ts (synth voices)  platform/soundPacks.ts (packs + cues)  platform/music.ts (tracks)  platform/fake.ts
│   ├── input/devices/pointer.ts  input/devices/keys.ts  input/devices/gamepad.ts  input/devices/press.ts (iOS :active, audio-unlock gesture)  input/devices/segmented.ts (difficulty drag)  input/devices/tilt.ts (Credits card tilt)  input/devices/aimSlider.ts (VoiceOver aim → AimNudge)
│   ├── input/intents.ts  input/aim.ts  input/placement.ts  input/hud.ts
│   ├── render/stage.ts  render/layout.ts  render/motion.ts  render/juice.ts (juice helpers, PerfMonitor)
│   ├── ui/screens/*.tsx  ui/components/*.tsx (Tray, PieceIcon, Coach)  ui/tour.ts  ui/focus.ts  ui/textSize.ts (Text size × Dynamic Type)  ui/styles.css  ui/legal/privacy.ts (policy points, = PRIVACY.md)  ui/legal/notices.json (licence notices, pnpm notices)
│   └── app/fsm.ts  app/loop.ts  app/session.ts  app/errors.ts  app/feedback.ts  app/haptics.ts  app/sfxGate.ts  app/audioDirector.ts  app/perfBoard.ts (dev/E2E: PRF-04 board, PRF-01 fixture)
├── assets/brand/                    # app-icon.svg master + app-icon-1024.png export (pnpm brand:icon)
├── tests/golden/  tests/fixtures/  tests/bench/
├── e2e/                             # Playwright specs (phone + tv profiles), test hooks; visual.spec.ts-snapshots/ (E2E-07 baselines from CI)
├── tools/levelgen/ (generate.ts, solve.ts = level bot, levelgen.ts, solutions.json)  tools/gen-constants.ts  tools/screenshots.ts  tools/brand-icon.mjs  tools/notices.mjs
├── ios/                             # generated by Capacitor on a macOS runner, committed; App/App/PrivacyInfo.xcprivacy (REL-08)
├── android/                         # flavors: phone, tv
├── fastlane/                        # Fastfile, Matchfile, Appfile, metadata/
├── pnpm-workspace.yaml             # build-script allowlist + security `overrides:` (Tech Spec §11)
└── .github/workflows/ (ci, codeql, android, ios, ios-release, ios-bootstrap, nightly, release-please)  .github/pull_request_template.md  .github/dependabot.yml
```

## 5. Decisions (ADRs)
| ADR | Decision | Status |
|---|---|---|
| [0001](adr/0001-web-first-pwa-then-capacitor.md) | Web tech (TypeScript) packaged natively with Capacitor | Amended: native-only |
| [0002](adr/0002-pixijs-with-custom-physics.md) | PixiJS rendering + hand-written physics | Accepted |
| [0003](adr/0003-deterministic-core.md) | Deterministic headless core | Accepted |
| [0004](adr/0004-aws-s3-cloudfront-terraform.md) | AWS hosting | **Superseded by 0007** |
| [0005](adr/0005-ios-builds-without-a-mac.md) | iOS builds/signing on GitHub macOS runners | Accepted |
| [0006](adr/0006-preact-dom-ui-over-canvas.md) | Preact DOM UI over a Pixi canvas | Accepted |
| [0007](adr/0007-native-only-no-hosting.md) | No hosted web version | Accepted |
| [0008](adr/0008-input-intents-tv-ready.md) | Device-agnostic input intents (touch, D-pad, gamepad) | Accepted |
| [0009](adr/0009-opt-in-rewarded-ads.md) | Opt-in rewarded ads only, behind a platform port | **Proposed** |
| [0010](adr/0010-in-app-purchases-at-launch.md) | In-app purchases at launch: coin packs + Supporter pack, StoreKit 2 on device | Accepted |
| [0011](adr/0011-all-rights-reserved.md) | All rights reserved, repo stays public | Accepted |
| [0012](adr/0012-game-center-at-launch.md) | Game Center leaderboards and achievements at launch, no accounts of our own | Accepted |

## 6. Cross-cutting
| Concern | Approach |
|---|---|
| Form factor | `VITE_FORM_FACTOR` (`phone` \| `tv`) selects layout, input defaults, and performance mode at build time |
| Test hooks | `VITE_TEST_HOOKS=1` (set by `.env.e2e`; `pnpm build:e2e` → `dist-e2e/`, which Playwright serves) exposes `window.__bb` (`place`, `fireAt`, `setSeed`, `state`, `fastForward`, `cellCenter`; levels are started through the real UI, then `fireAt`/`fastForward` as usual, E2E-05) in E2E builds only. The E2E build also honors `?insets=top,right,bottom,left` to emulate safe areas (E2E-08). Release builds contain none of it (E2E-09 checks `dist/`) |
| Logging | 500-entry in-memory ring buffer; never sent anywhere |
| Theming | One `content/themes.ts` catalog → CSS variables on `<html>` (DOM, via `ui/theme.ts`) + Pixi theme object (`Renderer.setTheme`) |
| Focus navigation | All menus use a roving-tabindex focus manager from day one (TV-ready) |
| Versioning | release-please; version shown in Settings |
