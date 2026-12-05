# ADR 0001 — Build with web tech (TypeScript), package natively with Capacitor

- **Status:** Accepted 2026-12-05 · **Amended** 2026-12-05: no PWA/hosted web version (see ADR 0007)

## Context
Primary target is iPhone, then Android phones, then Google TV. No Mac; TypeScript/fullstack background; minimal budget.

## Options
1. **Native Swift (SpriteKit):** best iOS feel; needs a Mac daily; no Android/TV; new language.
2. **Unity / Godot:** real engines; iOS export still needs Xcode; heavier tooling; new languages.
3. **React Native / Expo:** great for apps, awkward for a physics canvas game.
4. **TypeScript + Capacitor:** one codebase for iOS, Android phone, and Android TV; native builds in CI; browser dev loop.

## Decision
Option 4. ~~Ship a PWA first~~ (amended): ship only native apps. The browser build is a development and testing target only.

## Consequences
- ✅ One codebase for iPhone, Android phone, and Google TV; existing skills apply.
- ✅ Native features (haptics, audio session, lifecycle) via Capacitor plugins.
- ⚠️ iOS WKWebView renders at 60 Hz; acceptable for this genre.
- ⚠️ App Review 4.2 risk for web-tech apps; mitigated by bundling everything and a substantial original game.
- ⚠️ With no PWA, the $99 Apple fee is needed to run the real app on iPhone (from M3b, after the LAN playtest decision). LAN playtesting covers the gap.
