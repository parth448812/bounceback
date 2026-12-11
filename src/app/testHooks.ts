// E2E-only hooks (Architecture §6). Loaded only when VITE_TEST_HOOKS=1; release builds must not
// contain this module (E2E-09).
import { AIM_TABLE, COLS } from '../core/index';
import type { Booted } from './bootstrap';
import { testGameCenterLog } from '../platform/web';
import { tickMedianMs } from './perfBoard';
import type { TestState } from './testHooks.types';

export function installTestHooks(b: Booted, savedHash: () => string | null): void {
  const run = () => b.app.session?.run ?? null;
  window.__bb = {
    ready: true,
    state: () => {
      const r = run();
      const pieces: TestState['pieces'] = [];
      if (r) {
        r.state.grid.forEach((c, i) => {
          if (c.kind === 'piece')
            pieces.push({
              type: c.type,
              row: Math.floor(i / COLS) - r.state.offRows,
              col: i % COLS,
            });
        });
      }
      return {
        screen: b.app.fsm.state,
        hash: b.hash(),
        savedHash: savedHash(),
        turn: r?.state.turn ?? null,
        phase: r?.state.phase ?? null,
        turnTick: r?.state.turnTick ?? null,
        queue: r ? [...r.pieceQueue()] : [],
        tentative: r?.state.pieces.tentative ?? null,
        pieces,
        placing: b.app.session?.placement.state ?? null,
        guide:
          r && b.app.session && r.state.phase === 'AIMING'
            ? (b.app.session.aim.preview(r, 'short')?.points ?? null)
            : null,
      };
    },
    setSeed: (seed) => {
      b.app.nextSeed = seed >>> 0;
    },
    place: (p) => {
      const ok = run()?.setPlacement(p).ok ?? false;
      b.frame();
      return ok;
    },
    fireAt: (i) => {
      const d = AIM_TABLE[i];
      const s = b.app.session;
      const ok = d && s ? s.fire(d) : false;
      b.frame();
      return ok;
    },
    fastForward: () => {
      const s = b.app.session;
      if (!s) return;
      for (let n = 0; n < 20_000 && s.run.state.phase === 'RESOLVING'; n++) s.step();
      s.endFrame();
      b.frame();
    },
    cellCenter: (row, col) => b.toClient({ x: col * 100 + 50, y: row * 100 + 50 }),
    saved: () => Promise.resolve(savedHash()),
    grantCoins: (n) => {
      b.app.grantCoins(n);
    },
    perfTickMs: () => tickMedianMs(() => performance.now()),
    gc: testGameCenterLog(),
  };
}
