# ADR 0007 — Native apps only; no hosted web version

- **Status:** Accepted (2026-12-05) · Supersedes ADR 0004

## Context
The game was originally going to be played as a home-screen PWA before paying for the Apple Developer Program. The product owner prefers a native-only product.

## Decision
- No website, PWA, or hosting of any kind.
- The browser build is used only for local development (`pnpm dev`, LAN playtesting in iPhone Safari) and automated tests (Playwright).
- Store-required URLs point at the public repo (`PRIVACY.md`, Issues).

## Consequences
- ✅ No infrastructure to run, secure, or pay for; no service worker or PWA edge cases.
- ✅ One product surface to polish.
- ⚠️ Apple's $99/yr is needed from the first playable milestone (M3) to install the real app on iPhone (TestFlight), since there's no Mac for free on-device provisioning.
- ⚠️ No AWS/Terraform showcase in this repo; recorded in ADR 0004 if revived.
- Android phones and Google TV can still run free sideloaded debug APKs.
