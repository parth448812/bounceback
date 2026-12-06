import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { enableActiveStates, onFirstGesture } from './press';

describe('button press feedback (GDD §10.1, Tech Spec §7.5)', () => {
  it('UI-25 enableActiveStates adds one passive touchstart listener that reads nothing', () => {
    const calls: [string, unknown, unknown][] = [];
    const doc = {
      addEventListener: (type: string, fn: unknown, opts: unknown) => {
        calls.push([type, fn, opts]);
      },
    };
    enableActiveStates(doc);
    expect(calls).toHaveLength(1);
    const [type, fn, opts] = calls[0] ?? [];
    expect(type).toBe('touchstart');
    expect(opts).toEqual({ passive: true });
    // The handler must not look at the event (input goes through intents only, ADR 0008).
    const untouchable = new Proxy(
      {},
      {
        get: () => {
          throw new Error('event read');
        },
      },
    );
    expect(() => {
      (fn as (e: unknown) => void)(untouchable);
    }).not.toThrow();
  });

  it('UI-25 buttons scale on press through `scale`, springing back; Reduced motion keeps them still', () => {
    const css = readFileSync(join(import.meta.dirname, '../../ui/styles.css'), 'utf8');
    expect(css).toMatch(/button:active\s*\{[^}]*\bscale:\s*0\.94/);
    expect(css).toMatch(
      /button\s*\{[^}]*transition:[^;}]*\bscale\b[^;}]*cubic-bezier\(0\.34,\s*1\.8/,
    );
    expect(css).toMatch(/\.reduce-motion button:active[^{]*\{[^}]*\bscale:\s*none/);
    // Settings rows don't shrink inside their card: a rounded inset highlight fills the row.
    expect(css).toMatch(/\.set-row:active\s*\{[^}]*\bscale:\s*none/);
    expect(css).toMatch(/\.set-row::before\s*\{[^}]*\binset:\s*4px[^}]*border-radius:\s*14px/);
    expect(css).toMatch(/\.set-row:active::before\s*\{[^}]*\bopacity:\s*1/);
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*button:active[^{]*\{[^}]*\bscale:\s*none/,
    );
  });
});

describe('audio unlock gesture (Tech Spec §7.6)', () => {
  it('INP-09 onFirstGesture calls back once on the first pointerdown or keydown, reading nothing, then removes its listeners', () => {
    const listeners = new Map<string, () => void>();
    const removed: string[] = [];
    const doc = {
      addEventListener: (type: string, fn: () => void) => {
        listeners.set(type, fn);
      },
      removeEventListener: (type: string) => {
        removed.push(type);
        listeners.delete(type);
      },
    };
    let calls = 0;
    onFirstGesture(doc, () => {
      calls++;
    });
    expect([...listeners.keys()].sort()).toEqual(['keydown', 'pointerdown', 'touchend']);
    listeners.get('pointerdown')?.();
    expect(calls).toBe(1);
    expect(removed.sort()).toEqual(['keydown', 'pointerdown', 'touchend']);
    expect(listeners.size).toBe(0);
  });
});
