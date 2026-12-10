# ADR 0008 — Device-agnostic input intents (touch, D-pad, gamepad)

- **Status:** Accepted (2026-12-05)

## Context
v1 targets touch phones, but Google TV support is planned (post-v1). TV apps must be fully usable with a 5-way D-pad remote and must not require a touchscreen; game controllers are optional. Retrofitting non-touch input onto touch-only code usually means a rewrite.

## Decision
- Devices (`pointer`, `keys`, `gamepad`) translate raw events into a small set of **intents** (`AimSet`, `AimStep`, `Fire`, `PlaceMode`, `CursorMove`, `Place`, `Rotate`, `TakeBack`, `Turbo`, `Recall`, `Ability`, `Pause`, `Back`).
- Controllers (aim, placement, HUD) consume only intents and call the core API.
- Step-based aiming uses a precomputed `AIM_TABLE` (329 directions, 0.5° apart), preserving the no-trig determinism rule.
- All menus use a focus manager (roving tabindex) from day one.
- Layout is a pure function of `(viewport, safeArea, formFactor)` with `phone` and `tv` variants.

## Consequences
- ✅ TV becomes a layout and packaging task, not a rewrite. Keyboard play on desktop comes for free (useful for dev and E2E).
- ✅ Intents are trivially unit-testable.
- ⚠️ Slightly more code in M3 (keys device + focus manager) for a feature that ships at M10.
