# ADR 0003 — Deterministic, headless core (seeded RNG, fixed timestep, no trig)

- **Status:** Accepted (2026-12-05)

## Context
TDD is a hard requirement. Games are notoriously hard to test when logic is tangled with rendering and frame timing. We also want resume-after-kill, a level-validating bot, and golden replay tests.

## Decision
- All rules live in `src/core`, which has no DOM/Pixi/platform imports (enforced by lint and a DOM-less tsconfig).
- Fixed 120 Hz ticks with 2 substeps; the render loop only decides how many ticks to run.
- sfc32 RNG seeded via splitmix32, in two independent streams (board generation, piece bag) so placing pieces never changes what spawns; RNG state is part of game state.
- No `Math.sin/cos/atan2` at runtime: angles are vectors; constants are precomputed literals. Only `+ − × ÷ sqrt` (IEEE-754 exact on every engine).
- Row-major ordering for every order-sensitive step.
- `stateHash` (FNV-1a 64 over canonical state) for golden tests and snapshot integrity.

## Consequences
- ✅ Same seed + same aims ⇒ identical game on every device and in Node.
- ✅ Resume = restore a turn-start snapshot; replays = seed + list of aims.
- ✅ Speed-up/turbo cannot change outcomes (they only run more ticks per frame).
- ⚠️ Any rule change can invalidate golden hashes → regenerate deliberately with a documented reason.
