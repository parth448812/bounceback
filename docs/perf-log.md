# Performance log

Numbers from `pnpm perf` (Node, plain `tsx`, `--expose-gc`). PRF-01 uses 300 balls under a full field of rows 0–7 (M1: 56 high-HP squares; from M2: 47 squares and 9 bumpers/mirrors), events drained every tick like the app loop.

| Date | Milestone | Machine | PRF-01 tick median | PRF-02 aimPreview median | PRF-03 heap growth / 10k ticks |
|---|---|---|---|---|---|
| 2026-12-05 | M1 baseline | Cloud dev container (Linux x64, Node 22.23) | 0.146 ms (budget 0.6) | 0.013 ms (budget 0.2) | ≈ 0 KB (budget 1 MB) |
| 2026-12-05 | M2 (47 blocks + 9 bumpers/mirrors) | Cloud dev container (Linux x64, Node 22.23) | 0.168–0.180 ms (budget 0.6) | 0.016 ms (budget 0.2) | ≈ 0 KB (budget 1 MB) |
| 2026-12-06 | M3 board 9×12 (70 blocks + 9 bumpers/mirrors) | Cloud dev container (Linux x64, Node 22.23) | 0.152 ms (budget 0.6) | 0.021 ms (budget 0.2) | ≈ 0 KB (budget 1 MB) |

Device numbers (PRF-04, NFR-01) start at M3/M7.

M2 note: the same M2 code on the M1 fixture measures about 0.16 ms, so most of the rise over the M1 baseline is the added mirror and bumper contacts plus container noise (±5% between runs). Still well inside the 0.6 ms budget.
