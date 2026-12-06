import { describe, expect, it, vi } from 'vitest';
import { Fsm, SCREENS, TRANSITIONS, type Screen } from './fsm';

const LEGAL: readonly [Screen, Screen][] = [
  ['BOOT', 'HOME'],
  ['HOME', 'LEVEL_MAP'],
  ['HOME', 'PRE_RUN'],
  ['HOME', 'GAME'],
  ['HOME', 'SHOP'],
  ['HOME', 'SETTINGS'],
  ['LEVEL_MAP', 'HOME'],
  ['LEVEL_MAP', 'PRE_RUN'],
  ['LEVEL_MAP', 'GAME'],
  ['PRE_RUN', 'GAME'],
  ['PRE_RUN', 'HOME'],
  ['PRE_RUN', 'LEVEL_MAP'],
  ['GAME', 'PAUSED'],
  ['GAME', 'RESULTS'],
  ['PAUSED', 'GAME'],
  ['PAUSED', 'HOME'],
  ['PAUSED', 'SETTINGS'],
  ['RESULTS', 'GAME'],
  ['RESULTS', 'HOME'],
  ['RESULTS', 'LEVEL_MAP'],
  ['SHOP', 'HOME'],
  ['SETTINGS', 'HOME'],
  ['SETTINGS', 'PAUSED'],
];

function at(state: Screen, dev: boolean, log = vi.fn()): Fsm {
  const f = new Fsm({ dev, log });
  f.state = state;
  return f;
}

describe('app state machine (Tech Spec §7.4)', () => {
  it('FSM-01 the transition table is exactly the legal list', () => {
    const table: [Screen, Screen][] = [];
    for (const from of SCREENS) for (const to of TRANSITIONS[from]) table.push([from, to]);
    expect(table.sort()).toEqual([...LEGAL].sort());
  });

  it.each(LEGAL)('FSM-01 %s → %s is legal', (from, to) => {
    const f = at(from, true);
    const seen = vi.fn();
    f.subscribe(seen);
    expect(f.go(to)).toBe(true);
    expect(f.state).toBe(to);
    expect(seen).toHaveBeenCalledWith(to, from);
  });

  it('FSM-01 illegal transitions throw in dev and are ignored (and logged) in prod', () => {
    const legal = new Set(LEGAL.map(([a, b]) => `${a}>${b}`));
    let illegal = 0;
    for (const from of SCREENS)
      for (const to of SCREENS) {
        if (legal.has(`${from}>${to}`)) continue;
        illegal++;
        expect(() => at(from, true).go(to)).toThrow(/illegal/i);
        const log = vi.fn();
        const f = at(from, false, log);
        expect(f.go(to)).toBe(false);
        expect(f.state).toBe(from);
        expect(log).toHaveBeenCalledOnce();
      }
    expect(illegal).toBe(SCREENS.length * SCREENS.length - LEGAL.length);
  });

  it('FSM-01 starts in BOOT', () => {
    expect(new Fsm({ dev: true }).state).toBe('BOOT');
  });
});
