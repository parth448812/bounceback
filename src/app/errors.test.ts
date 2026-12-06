import { describe, expect, it, vi } from 'vitest';
import { __testing } from '../../tests/support/index';
import { createRun, stateHash } from '../core/index';
import { checkInvariants } from './errors';
import { GameSession } from './session';

function session(dev: boolean) {
  const run = createRun({ mode: { kind: 'endless' }, seed: 5, ability: 'powerShot' });
  const toast = vi.fn();
  const s = new GameSession(run, {
    dev,
    aimGuide: () => 'short',
    onTurnStart: () => undefined,
    onLost: () => undefined,
    onToast: toast,
    log: () => undefined,
  });
  return { s, toast };
}

describe('error handling (Tech Spec §10)', () => {
  it('ERR-01 checkInvariants flags NaN, out-of-board balls and negative counts', () => {
    const run = createRun({ mode: { kind: 'endless' }, seed: 1, ability: 'powerShot' });
    expect(checkInvariants(run.state)).toBeNull();
    __testing.placeBall(run, { x: 100, y: 100, vx: Number.NaN, vy: -12 });
    expect(checkInvariants(run.state)).toMatch(/non-finite/);
    const r2 = createRun({ mode: { kind: 'endless' }, seed: 1, ability: 'powerShot' });
    __testing.placeBall(r2, { x: -30, y: 100, vx: 0, vy: -12 });
    expect(checkInvariants(r2.state)).toMatch(/outside/);
    const r3 = createRun({ mode: { kind: 'endless' }, seed: 1, ability: 'powerShot' });
    r3.state.ballCount = -1;
    expect(checkInvariants(r3.state)).toMatch(/negative/);
  });

  it('ERR-01 injected invariant violation (prod) → last snapshot restored, toast emitted', () => {
    const { s, toast } = session(false);
    const before = stateHash(s.run);
    __testing.placeBall(s.run, { x: 300, y: 300, vx: Number.NaN, vy: Number.NaN });
    s.step();
    s.endFrame();
    expect(toast).toHaveBeenCalledWith('Turn reset');
    expect(s.run.state.phase).toBe('AIMING');
    expect(stateHash(s.run)).toBe(before);
  });

  it('ERR-01 in dev the violation throws', () => {
    const { s } = session(true);
    __testing.placeBall(s.run, { x: 300, y: 300, vx: Number.NaN, vy: Number.NaN });
    s.step();
    expect(() => {
      s.endFrame();
    }).toThrow(/invariant/i);
  });
});
