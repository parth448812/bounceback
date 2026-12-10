# ADR 0011 — All rights reserved, public repo

- **Status:** Accepted (2026-12-10)

## Context
The repo started under the MIT License (M0) as a portfolio project. Before the App Store launch with in-app purchases (ADR 0010), Parth asked about the risks of a public repo for a paid-for app and compared MIT, all rights reserved and a private repo. MIT lets anyone copy the game, reskin it and sell it, including on the App Store. A private repo hides the portfolio and costs Actions minutes (public repos run GitHub-hosted standard runners free; private repos on GitHub Free get $12 of compute a month, and macOS minutes cost $0.062).

## Decision
- From 2026-12-10 the repo is **all rights reserved**: public to read, with no license to copy, modify, distribute or sell (`LICENSE`, `package.json` `"license": "UNLICENSED"`, README, Settings › Credits).
- The repo stays **public** (portfolio, free CI).
- Third-party parts keep their own licenses (Fredoka under the OFL; npm packages per Tech Spec §11).

## Consequences
- ✅ Legal grounds to take down clones (App Store and GitHub DMCA processes).
- ⚠️ Commits made before the change were MIT and stay MIT for anyone who already has them; the change only protects new work.
- ⚠️ Outside contributions would need a contributor agreement; none are expected.
- ⚠️ Being public still means anyone can read the save format and game rules. Secrets were never in the repo (signing material lives in the private certs repo and CI secrets), and purchases are checked by StoreKit, not by our code.
