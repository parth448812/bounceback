# Bounceback — CI/CD & Build Infrastructure

No servers and no hosting. The app ships as native packages built by GitHub Actions. The only "infrastructure" is the pipeline and its secrets.

## 1. Pipeline overview
```mermaid
flowchart LR
  PR["Pull request"] --> CI["ci.yml (ubuntu)<br/>lint · typecheck · boundaries · unit/property/golden<br/>coverage gates · build · Playwright · bundle size · tests-first<br/>+ dependency audit job"]
  PR --> CQL["codeql.yml (ubuntu)<br/>CodeQL: TypeScript + workflows"]
  MAIN["Push to main"] --> CI
  MAIN --> CQL
  MAIN --> AND["android.yml (ubuntu)<br/>debug APK artifact (phone flavor)"]
  MAIN --> IOSB["ios.yml build-only (xcode-27)<br/>simulator build smoke"]
  TAG["Release created vX.Y.Z<br/>(release-please)"] --> IOS["ios-release.yml (xcode-27, env release)<br/>fastlane: match → build → TestFlight"]
  TAG --> ANDR["android.yml release<br/>signed AAB (+ Play internal track, optional)"]
  NIGHT["nightly.yml (cron)"] --> N1["balance sim · level pack bot validation<br/>levelgen determinism · mutation tests<br/>iOS simulator + Android emulator smoke screenshots"]
```

## 2. Workflows
| Workflow | Trigger | Runner | Steps |
|---|---|---|---|
| `ci.yml` | PR, push | `ubuntu-latest` | pnpm install (frozen, cached) → ESLint → `tsc -b` (incl. DOM-less `tsconfig.core.json`) → dependency-cruiser → Vitest (unit + property + golden) with coverage gates → `vite build` (phone and tv form factors) → bundle-size check → Playwright (WebKit iPhone profile + Chromium; TV landscape profile from M10) → `tests-first` check → upload reports (coverage, Playwright report, E2E-07 actual images and baselines). A separate `audit` job runs `pnpm audit --audit-level high` (all dependencies, dev tools included) and fails on any high or critical advisory (SEC-02) |
| `codeql.yml` | PR, push to main, Mondays 09:41 UTC, manual | `ubuntu-latest` | CodeQL `security-extended` queries for `javascript-typescript` (app, tools, tests) and `actions` (the workflows), no build needed (`build-mode: none`); results go to the repo's Security › Code scanning tab. Only this job gets `security-events: write` (SEC-03) |
| `android.yml` | push to main | `ubuntu-latest` | build web → `cap sync android` → `./gradlew assemblePhoneDebug` → upload `bounceback-phone-debug.apk` as an artifact (sideload on any Android device for free) |
| `android.yml` (release) | tag `v*` | `ubuntu-latest` | `bundlePhoneRelease` (and `bundleTvRelease` from M10) signed with the upload key → attach AABs to the GitHub Release; optional fastlane `supply` to the Play internal track |
| `ios.yml` (build-only) | push to main | `xcode-27` | build web → `cap sync ios` → `xcodebuild` for the iOS Simulator (unsigned) → proves the native project compiles |
| `ios-release.yml` | called by `release-please.yml` when a release is created; tag `v*` pushed by a person; manual | `xcode-27`, environment `release` | build web → `cap sync ios` → `bundle exec fastlane ios beta`: `setup_ci`, `app_store_connect_api_key`, `match(type: "appstore", readonly: true)`, switch the App target to manual signing with the match profile, version = `package.json` version, build number = latest TestFlight build + 1, `build_app`, `upload_to_testflight` (doesn't wait for processing). Tags created by release-please use `GITHUB_TOKEN`, which triggers no workflows, so release-please calls this workflow directly |
| `ios-bootstrap.yml` | manual, once (M3b), and again when the distribution cert expires (yearly) | `xcode-27`, environment `release` | `bundle exec fastlane ios bootstrap`: `match` in write mode creates the Apple Distribution cert and App Store profile and pushes them, encrypted, to `bounceback-certs`. Not needed for `ios/` itself: Capacitor 8 uses Swift Package Manager, so `cap add ios` ran on Linux at M0 and `ios/` is committed |
| `nightly.yml` | cron 03:17 ET, manual | ubuntu + macos | BAL-01 (Endless balance bot, report-only); BAL-02..04 (`pnpm levelgen --check --from a --to b` in three shards, 25–200, 201–350, 351–500: re-solves the range and the tutorial with the bot and fails if `levels.json` or `solutions.json` would change; the 25–200 shard also replays every level's solution with `BAL_FULL=1`, while `ci.yml` replays 1–200 plus every 10th level of 201–500); Stryker mutation (`mutation-core`: `pnpm mutation`, core, report only, HTML/JSON report as an artifact); NAT-01 iOS simulator launch + screenshot; NAT-02 Android emulator launch + screenshot |
| `ios-store.yml` | manual only (M8, when the listing text or screenshots change) | `xcode-27`, environment `release` | `bundle exec fastlane ios store`: `upload_to_app_store` (deliver) with the API key sends `fastlane/metadata` (name, subtitle, description, keywords, promotional text, URLs, categories, review notes) and `fastlane/screenshots` (`pnpm store:shots`, committed) for the `package.json` version; `skip_binary_upload`, `submit_for_review: false`, `overwrite_screenshots`. Attaching the build and pressing Submit stay manual in App Store Connect (Release §4) |
| `release-please.yml` | push to main | `ubuntu-latest` | Maintains the release PR and changelog; merging it tags `vX.Y.Z` and calls `ios-release.yml`, which still waits for Parth's approval on the `release` environment |
| `visual-baselines.yml` | manual | `ubuntu-latest` | Regenerates the E2E-07 baselines for both Playwright projects (`pnpm e2e:update-visual`) on the same image CI compares on, then pushes one commit to the `visual-baselines` branch (job-level `contents: write`, never main). Cherry-pick that commit onto main to accept the new look |

Standard GitHub-hosted runners, including macOS (`xcode-27` is the macOS 27 image with Xcode 27, so App Store uploads use the iOS 27 SDK), are free and unlimited on **public** repositories, which is why the repo is public from day one.

## 3. Quality gates (block merge)
| Gate | Threshold |
|---|---|
| Unit/property/golden tests | 100% pass |
| Coverage | `core` ≥ 95% lines / 90% branches; `meta`, `input` ≥ 90% lines; global ≥ 85% lines |
| Boundaries | dependency-cruiser zero violations |
| Bundle size | JS ≤ 400 KB gz; total ≤ 1.5 MB gz |
| Benchmarks | `tick()` ≤ 0.6 ms median and ≤ 20% regression vs baseline |
| E2E + visual | 100% pass (visual diffs require an explicit baseline update commit). E2E-07 baselines are per browser and OS and come from the Ubuntu runner: Playwright runs with `updateSnapshots: 'missing'`, so a screen with no baseline yet writes one and passes (it lands in the `reports` artifact under `e2e/visual.spec.ts-snapshots/`, to be committed); a changed screen fails, and its run's `reports` artifact holds the new images (`test-results/**/*-actual.png`); or run the `visual-baselines` workflow and cherry-pick its commit from the `visual-baselines` branch, with the reason in the commit. Windows-made baselines never match CI |
| tests-first | Source changes under `src/**` include test changes (or label `no-test-needed` + reason) |
| Workflow lint | `actionlint` clean |
| Dependency audit | `pnpm audit --audit-level high` clean (SEC-02) |
| Code scanning | CodeQL reports no new alerts (review in Security › Code scanning) |
| Workflow hardening | SEC-01: every third-party action pinned to a full commit SHA, top-level `permissions: contents: read`, no `pull_request_target`/`workflow_run`, checkouts with `persist-credentials: false`, event text reaches scripts only through `env` |

## 4. Supply chain & secrets
- Actions pinned by full commit SHA with the version in a comment (SEC-01); Dependabot for npm, GitHub Actions, Gradle, and Bundler (weekly version PRs, SEC-04). Get a tag's commit with `git ls-remote --tags <repo>` (use the `^{}` line for annotated tags).
- `permissions:` minimal per job (`contents: read` by default; only `release-please` writes contents/PRs and only CodeQL writes `security-events`). No `pull_request_target` or `workflow_run` triggers, so fork PRs never run with secrets or a write token. Checkouts set `persist-credentials: false`. Values from the event (PR SHAs, labels) reach scripts only through `env:` (no `${{ }}` inside `run:`), which blocks script injection.
- Dependency audit: `pnpm audit --audit-level high` in CI (SEC-02). Transitive fixes go under `overrides:` in `pnpm-workspace.yaml` and in Tech Spec §11 (today: `tar` 8.1.3 for `@capacitor/cli`).
- Code scanning: CodeQL on PRs, main, and weekly (`codeql.yml`, SEC-03).
- Repository settings (Settings › Code security; not in the repo, so set once by hand or with `gh api`): Dependabot alerts and Dependabot security updates on; secret scanning and push protection on (a push that contains a recognised token is blocked before it lands); private vulnerability reporting on ([SECURITY.md](../SECURITY.md)). Since 2026-12-11 (after 1.0.0 was submitted) `main` is protected by a repository ruleset: no deletions or force pushes; changes land only through a pull request (0 approvals, squash merge only, so the squashed title must be a Conventional Commit for `commitlint --last`); required checks `ci`, `audit`, `simulator-build`, `debug-apk` and `analyze (javascript-typescript)` (so `ios.yml` and `android.yml` also run on pull requests into `main`). Repository admins may bypass for pull requests only, because release-please PRs are opened with `GITHUB_TOKEN` and get no CI runs.
- Save-code import is the app's only untrusted input (a code pasted by the player). It is size-capped, bomb-proof, prototype-safe and range-checked (Tech Spec §6.3) and fuzzed with fast-check (SAV-13).
- Secrets in GitHub encrypted secrets, scoped to a `release` environment that requires your approval (Settings → Environments → `release` → Required reviewers: you; deployment branches and tags: `main` and `v*`). Only jobs with `environment: release` can read them (REL-04), and fork PRs never can.
- Fastlane runs from the committed `Gemfile.lock` (`bundle exec`), so CI never resolves gems on the fly.

| Secret | Purpose | Added at |
|---|---|---|
| `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` | App Store Connect API key (no Apple password or 2FA in CI). `ASC_KEY_P8` is the full text of the `.p8` file, including the BEGIN/END lines | M3b |
| `MATCH_GIT_URL`, `MATCH_PASSWORD`, `MATCH_GIT_BASIC_AUTHORIZATION` | fastlane match certs repo (**private** `bounceback-certs`). URL is the HTTPS clone URL; password is a long random passphrase that encrypts the certs (keep a copy in a password manager); basic auth is base64 of `<github-user>:<fine-grained PAT>` where the PAT has Contents read/write on `bounceback-certs` only | M3b |
| `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | Android upload key | M3 |
| `PLAY_SERVICE_ACCOUNT_JSON` | Google Play uploads (optional) | M8 |

## 5. Public URLs the stores need (no hosting)
| Need | Where |
|---|---|
| Privacy policy | `https://github.com/parth448812/bounceback/blob/main/PRIVACY.md` |
| Support URL | `https://github.com/parth448812/bounceback/blob/main/SUPPORT.md` |
| Marketing URL (optional) | Repo README |

## 6. Local development (no deployment involved)
| Loop | How | Cost |
|---|---|---|
| Desktop | `pnpm dev` → browser with mobile emulation (and `?debug=1`) | $0 |
| Real iPhone feel, before paying Apple | `pnpm dev --host` on the Windows PC → open `http://<PC-LAN-IP>:5173` in iPhone Safari on the same Wi-Fi (allow Node in Windows Firewall, Private network). Local only, nothing hosted | $0 |
| Real native app on iPhone | Tag → TestFlight (from M3b, after enrolling) | $99/yr |
| Android phone / Google TV | Download the debug APK artifact → sideload (phone: allow unknown apps; TV: Developer options → `adb connect <tv-ip>` → `adb install`) | $0 |
| TV without a TV | Android Studio emulator with a Google TV system image, or the CI emulator screenshots | $0 |

## 7. Superseded
The earlier AWS S3 + CloudFront + Terraform hosting design was dropped when the web version was removed (see [ADR 0004](adr/0004-aws-s3-cloudfront-terraform.md), superseded by [ADR 0007](adr/0007-native-only-no-hosting.md)).
