// Runtime invariant checks (Tech Spec §10). Dev: throw. Prod: restore the last turn snapshot.
import type { RunState } from '../core/index';

const R = 12;
const W = 700;
const H = 1000;

/** A description of the first violated invariant, or null. */
export function checkInvariants(s: RunState): string | null {
  for (const b of s.balls) {
    if (!b.alive) continue;
    if (
      !Number.isFinite(b.x) ||
      !Number.isFinite(b.y) ||
      !Number.isFinite(b.vx) ||
      !Number.isFinite(b.vy)
    )
      return `ball ${b.id} has non-finite state`;
    if (b.x < -R || b.x > W + R || b.y < -R || b.y > H + R)
      return `ball ${b.id} outside the board at (${b.x}, ${b.y})`;
  }
  if (s.ballCount < 0 || s.ballsToLaunch < 0 || s.turnTick < 0 || s.turn < 1)
    return 'negative counts';
  return null;
}

export class InvariantError extends Error {
  constructor(msg: string) {
    super(`Invariant violated: ${msg}`);
    this.name = 'InvariantError';
  }
}

/** In-memory ring buffer for logs (Architecture §6). Never sent anywhere. */
export class LogBuffer {
  private buf: string[] = [];
  constructor(private readonly cap = 500) {}
  add(msg: string): void {
    this.buf.push(msg);
    if (this.buf.length > this.cap) this.buf.shift();
  }
  entries(): readonly string[] {
    return this.buf;
  }
}
