# Security policy

Bounceback is an offline, single-player game: it makes no network calls, has no accounts or servers, and keeps its save data on the device (see [PRIVACY.md](PRIVACY.md)).

## Supported versions

Only the latest TestFlight / store build is supported. Fixes ship in the next release.

## Report a vulnerability

Please use GitHub's **private vulnerability reporting**: the repository's **Security** tab → **Report a vulnerability**. Don't open a public issue for a security problem.

Useful things to include: the build version (Settings › About), the device and OS version, and the steps or the save code that triggers the problem. Expect a first reply within a week.

## What's in place

How the repository and release pipeline are protected (dependency audits, CodeQL, Dependabot, secret scanning, pinned Actions, the approval-gated `release` environment) is described in [docs/05-CI-CD.md §4](docs/05-CI-CD.md#4-supply-chain--secrets).
