# ADR 0002 — PixiJS v8 for rendering, hand-written physics

- **Status:** Accepted (2026-12-05)

## Context
Up to ~300 balls, ~70 blocks, particles, at 60 fps on iPhone. Physics is narrow: circles vs axis-aligned squares and right triangles, no ball–ball collision, constant speed. Must be deterministic and unit-testable.

## Options
1. **Phaser 3** — full framework (scenes, input, audio, Arcade/Matter physics). Physics engines aren't deterministic across devices by contract and are hard to drive tick-by-tick in unit tests.
2. **Plain Canvas 2D** — zero deps; CPU-bound drawing struggles with hundreds of sprites + particles on older phones.
3. **PixiJS v8 + custom physics** — fast WebGL batching, small API surface (renderer only); physics written by us in pure TS.

## Decision
Option 3. Pixi renders; `src/core` owns all game logic and physics.

## Consequences
- ✅ Physics is ~500 lines we fully understand and test (deterministic, no trig, fixed step).
- ✅ Renderer is swappable; core runs in Node for tests, the bot, and level generation.
- ⚠️ We write our own scene management/tweens (small) and must avoid Pixi's `new Function` usage under CSP by importing `pixi.js/unsafe-eval`.
- ⚠️ Force `preference: 'webgl'` on iOS for stability; revisit WebGPU later.
