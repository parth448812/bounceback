// Dev-only debug overlay (`?debug=1`, Tech Spec §7.5): FPS, ms/frame, balls in flight.
import type { Booted } from './bootstrap';

export function installDebugOverlay(b: Booted): void {
  const el = document.createElement('div');
  el.className = 'debug-overlay';
  document.body.append(el);
  let frames = 0;
  let worst = 0;
  let last = performance.now();
  let windowStart = last;
  const tick = (now: number) => {
    frames++;
    worst = Math.max(worst, now - last);
    last = now;
    if (now - windowStart >= 1000) {
      const fps = (frames * 1000) / (now - windowStart);
      const balls = b.app.session?.run.state.balls.filter((x) => x.alive).length ?? 0;
      el.textContent = `${fps.toFixed(0)} fps · worst ${worst.toFixed(1)} ms · ${balls} balls`;
      frames = 0;
      worst = 0;
      windowStart = now;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
