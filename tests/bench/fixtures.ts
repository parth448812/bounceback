// Shared perf fixtures (Test Plan §4.25). On the 9×12 board rows 0–8 hold the full PRF-01 field:
// 70 high-HP squares, 9 pieces (bumpers and mirrors) and 2 gaps, with 300 balls below in rows 10–11.
// The fixture lives in src/app/perfBoard.ts so E2E-24 can time it in each browser engine too.
export { PERF_BALLS, medianMs, perfTickRun as perfRun } from '../../src/app/perfBoard';
