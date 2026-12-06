import { describe, expect, it } from 'vitest';
import { HAPTIC_MIN_GAP_MS, HapticGate } from './haptics';

function setup(on = true) {
  const calls: string[] = [];
  let enabled = on;
  const gate = new HapticGate(
    {
      impact: (s) => calls.push(s),
      warning: () => calls.push('warning'),
    },
    () => enabled,
  );
  return { gate, calls, set: (v: boolean) => (enabled = v) };
}

describe('haptics (Tech Spec §7.1)', () => {
  it('HAP-01 block-destroyed impacts are throttled to one per 90 ms', () => {
    expect(HAPTIC_MIN_GAP_MS).toBe(90);
    const h = setup();
    h.gate.blockDestroyed(1000);
    h.gate.blockDestroyed(1016);
    h.gate.blockDestroyed(1089);
    expect(h.calls).toEqual(['light']);
    h.gate.blockDestroyed(1090);
    expect(h.calls).toEqual(['light', 'light']);
    h.set(false);
    h.gate.blockDestroyed(5000);
    expect(h.calls).toEqual(['light', 'light']);
  });

  it('DNG-03 a warning plays once when a turn starts in danger', () => {
    const h = setup();
    h.gate.turnStart(3, false);
    expect(h.calls).toEqual([]);
    h.gate.turnStart(4, true);
    h.gate.turnStart(4, true);
    expect(h.calls).toEqual(['warning']);
    h.gate.turnStart(5, true);
    expect(h.calls).toEqual(['warning', 'warning']);
    h.set(false);
    h.gate.turnStart(6, true);
    expect(h.calls).toEqual(['warning', 'warning']);
  });
});
