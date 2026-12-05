# ADR 0005 — Build and sign iOS in GitHub Actions macOS runners with fastlane

- **Status:** Accepted, to be validated in two steps (2026-12-05): the unsigned simulator build in M0 (`ios.yml` build-only), and the signed TestFlight upload at the start of M3b (after enrolling)

## Context
No Mac available. iOS builds require Xcode (macOS only); signing normally happens in Xcode.

## Options
1. Buy/borrow a Mac — cost/availability.
2. Paid cloud build services (Ionic Appflow, Codemagic, etc.) — cost or limited free minutes.
3. **GitHub-hosted `macos-26` runners** (free and unlimited for standard runners on public repos) + **fastlane** (`match` for signing with an App Store Connect API key, `build_app`, `upload_to_testflight`).

## Decision
Option 3. The repo is public; signing material lives encrypted in a separate private repo (`match`), secrets in GitHub encrypted secrets.

## Consequences
- ✅ $0 build infrastructure; reproducible builds.
- ✅ Generating the `ios/` project (`npx cap add ios`) needs no Mac: Capacitor 8 uses Swift Package Manager, so it ran on Linux at M0 and `ios/` is committed.
- ⚠️ Debugging native-only issues without a Mac is slower → keep native code minimal (plugins only), and do most debugging in the desktop browser or iPhone Safari over the LAN dev server with Eruda.
- Exit criteria: an unsigned simulator build succeeds from CI (M0), and a signed TestFlight upload succeeds from CI (M3b).
