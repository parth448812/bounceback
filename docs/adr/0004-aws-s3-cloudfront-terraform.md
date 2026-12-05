# ADR 0004 — Host the PWA on AWS S3 + CloudFront via Terraform

- **Status:** **Superseded** by [ADR 0007](0007-native-only-no-hosting.md) (2026-12-05)

## Original decision (kept for history)
Host the PWA on a private S3 bucket behind CloudFront (Origin Access Control), provisioned with Terraform ≥ 1.10 (S3 native state locking). GitHub Actions would deploy via OIDC roles, with security headers set in a CloudFront response headers policy and a $1 AWS Budget alert. Cost ≈ $0 within CloudFront's always-free tier.

## Why superseded
The product owner decided there will be no web version of the game. Native store builds bundle every asset, so no hosting is needed, and the stores' privacy-policy URL can point at a file in the public repo. If a web version or a landing page is wanted later, this design can be revived as-is.
