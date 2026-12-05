// E2E-only hooks (Architecture §6). Loaded only when VITE_TEST_HOOKS=1; release builds
// must not contain this module (E2E-09). M3 fills in place/fireAt/setSeed/loadLevel/state.
declare global {
  interface Window {
    __bb?: { ready: true };
  }
}

export function installTestHooks(): void {
  window.__bb = { ready: true };
}
