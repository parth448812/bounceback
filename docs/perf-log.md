# Performance log

Numbers from `pnpm perf` (Node, plain `tsx`, `--expose-gc`). PRF-01 uses 300 balls under a full field of rows 0–7 (M1: 56 high-HP squares; from M2: 47 squares and 9 bumpers/mirrors), events drained every tick like the app loop.

| Date | Milestone | Machine | PRF-01 tick median | PRF-02 aimPreview median | PRF-03 heap growth / 10k ticks |
|---|---|---|---|---|---|
| 2026-12-05 | M1 baseline | Cloud dev container (Linux x64, Node 22.23) | 0.146 ms (budget 0.6) | 0.013 ms (budget 0.2) | ≈ 0 KB (budget 1 MB) |
| 2026-12-05 | M2 (47 blocks + 9 bumpers/mirrors) | Cloud dev container (Linux x64, Node 22.23) | 0.168–0.180 ms (budget 0.6) | 0.016 ms (budget 0.2) | ≈ 0 KB (budget 1 MB) |
| 2026-12-06 | M3 board 9×12 (70 blocks + 9 bumpers/mirrors) | Cloud dev container (Linux x64, Node 22.23) | 0.152 ms (budget 0.6) | 0.021 ms (budget 0.2) | ≈ 0 KB (budget 1 MB) |
| 2026-12-06 | M7 (finale, SFX, perf mode; core unchanged) | Cloud dev container (Linux x64, Node 22.23) | 0.150 ms (budget 0.6) | 0.039 ms (budget 0.2) | ≈ 0 KB (budget 1 MB) |

**Browser engines (E2E-24, QA-T5-06):** the same PRF-01 fixture timed inside the E2E build with `__bb.perfTickMs()`, read from the `PRF-01 tick median in <project>` line of the E2E log.

| Date | Run | WebKit (JavaScriptCore, as on iPhone) | Chromium (V8) |
|---|---|---|---|
| 2026-12-10 | CI ubuntu-latest, main 3581d59 | 0.158 ms | 0.179 ms |

QA track 5 saw WebKitGTK run its whole determinism workload about 3.7× slower than V8, but the PRF-01 tick itself measures about the same in both engines once warmed up (well inside the 0.6 ms budget; E2E-24 fails above 2.4 ms). The device PRF-04 run settles it.

Device numbers (PRF-04, NFR-01) start at M3/M7. For a repeatable board use a dev build with `?board=prf04&debug=1` (Test Plan PRF-04). PRF-04 (iPhone 16 Pro Max ≥ 58 fps in a 300-ball turn) is Parth's manual check on the M7 TestFlight build; log it here.

**M7 bundle audit (2026-12-06, `pnpm size`):** JS 253.7 KB gz of 400 KB, total 262.8 KB gz of 1.5 MB. The M7 audio adds about 5.5 KB gz of code and no asset files (sounds are synthesized at load into 22.05 kHz buffers, 142 KB as 16-bit samples, inside the GDD §14 150 KB budget, SFX-01). The largest chunk is Pixi; nothing unused stands out.

M2 note: the same M2 code on the M1 fixture measures about 0.16 ms, so most of the rise over the M1 baseline is the added mirror and bumper contacts plus container noise (±5% between runs). Still well inside the 0.6 ms budget.
