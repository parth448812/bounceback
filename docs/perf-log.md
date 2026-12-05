# Performance log

Numbers from `pnpm perf` (Node, plain `tsx`, `--expose-gc`). PRF-01 uses 300 balls under a full field of 56 high-HP squares (rows 0–7), events drained every tick like the app loop.

| Date | Milestone | Machine | PRF-01 tick median | PRF-02 aimPreview median | PRF-03 heap growth / 10k ticks |
|---|---|---|---|---|---|
| 2026-12-05 | M1 baseline | Cloud dev container (Linux x64, Node 22.23) | 0.146 ms (budget 0.6) | 0.013 ms (budget 0.2) | ≈ 0 KB (budget 1 MB) |

Device numbers (PRF-04, NFR-01) start at M3/M7.
