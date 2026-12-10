# ADR 0007 — Native apps only; no hosted web version

- **Status:** Accepted (2026-12-05) · Supersedes ADR 0004 · Amended by ADR 0010 (StoreKit) and ADR 0012 (Game Center): Apple's frameworks talk to Apple's servers; our own code still makes no network calls

## Context
The game was originally going to be played as a home-screen PWA before paying for the Apple Developer Program. The product owner prefers a native-only product.

## Decision
- No website, PWA, or hosting of any kind.
- The browser build is used only for local development (`pnpm dev`, LAN playtesting in iPhone Safari) and automated tests (Playwright).
- Store-required URLs point at the public repo (`PRIVACY.md`, Issues).

## Consequences
- ✅ No infrastructure to run, secure, or pay for; no service worker or PWA edge cases.
- ✅ One product surface to polish.
- ⚠️ Apple's $99/yr is needed to install the real app on iPhone (TestFlight), since there's no Mac for free on-device provisioning. It is paid only if the M3a LAN playtest says yes (decision gate before M3b); until then iPhone playtesting uses Safari over the LAN dev server.
- ⚠️ No AWS/Terraform showcase in this repo; recorded in ADR 0004 if revived.
- Android phones and Google TV can still run free sideloaded debug APKs.
