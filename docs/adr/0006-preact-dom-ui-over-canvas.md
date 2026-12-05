# ADR 0006 — Menus in Preact (DOM), gameplay in the Pixi canvas

- **Status:** Accepted (2026-12-05)

## Context
Menus (home, level map, shop, settings, results) need text layout, scrolling, accessibility (VoiceOver), and quick iteration. Gameplay needs a GPU canvas.

## Options
1. Everything in Pixi — one rendering tech, but we'd rebuild scrolling, text input, and accessibility by hand.
2. **DOM overlay with Preact (3 KB, React-like) + Pixi canvas for the board** — natural for a React-familiar developer; native scrolling and accessibility.
3. Vanilla DOM — no framework cost, more boilerplate.

## Decision
Option 2. The canvas is mounted under the DOM UI; HUD buttons are DOM, the board is canvas. Theme colors flow from one `themes.ts` into CSS variables and the Pixi theme.

## Consequences
- ✅ Fast UI development and testing with Testing Library.
- ⚠️ Two rendering layers must agree on layout → `render/layout.ts` is the single source for board rect and is exported to CSS variables.
