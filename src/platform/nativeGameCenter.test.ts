import { describe, expect, it } from 'vitest';
import { createNativeGameCenter, type NativeGameCenterPlugin } from './nativeGameCenter';
import type { GcPlayer } from './types';

/** Fake of the Swift `GameCenter` plugin (ios/App/App/GameCenterPlugin.swift). */
class FakePlugin implements NativeGameCenterPlugin {
  readonly calls: unknown[][] = [];
  fail = false;
  alias: string | null = 'Parth';
  private cbs: ((e: { alias: string | null }) => void)[] = [];
  private result<T>(value: T): Promise<T> {
    return this.fail ? Promise.reject(new Error('native')) : Promise.resolve(value);
  }
  signIn() {
    this.calls.push(['signIn']);
    return this.result({ alias: this.alias });
  }
  submit(o: { scores: { board: string; value: number }[] }) {
    this.calls.push(['submit', o.scores]);
    return this.result(undefined);
  }
  report(o: { progress: { id: string; percent: number }[] }) {
    this.calls.push(['report', o.progress]);
    return this.result(undefined);
  }
  show(o: { view: string }) {
    this.calls.push(['show', o.view]);
    return this.result(undefined);
  }
  addListener(event: 'player', cb: (e: { alias: string | null }) => void): Promise<unknown> {
    this.calls.push(['listen', event]);
    this.cbs.push(cb);
    return Promise.resolve({ remove: () => Promise.resolve() });
  }
  emit(alias: string | null): void {
    for (const cb of this.cbs) cb({ alias });
  }
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('GC-08 native Game Center adapter (GameKit plugin)', () => {
  it('GC-08 is available; signIn resolves the alias, or null when declined, empty or failed', async () => {
    const plugin = new FakePlugin();
    const gc = createNativeGameCenter(plugin);
    expect(gc.available()).toBe(true);
    expect(await gc.signIn()).toEqual({ alias: 'Parth' });
    plugin.alias = null;
    expect(await gc.signIn()).toBeNull();
    plugin.alias = '';
    expect(await gc.signIn()).toBeNull();
    plugin.alias = 'Parth';
    plugin.fail = true;
    expect(await gc.signIn()).toBeNull();
  });

  it('GC-08 player events reach onPlayer (signing out in iOS Settings gives null)', () => {
    const plugin = new FakePlugin();
    const gc = createNativeGameCenter(plugin);
    const seen: (GcPlayer | null)[] = [];
    gc.onPlayer((p) => seen.push(p));
    plugin.emit('Parth');
    plugin.emit(null);
    expect(seen).toEqual([{ alias: 'Parth' }, null]);
  });

  it('GC-08 submit, report and show pass through; empty lists send nothing', async () => {
    const plugin = new FakePlugin();
    const gc = createNativeGameCenter(plugin);
    await gc.submit([{ board: 'bb.endless.hard', value: 42 }]);
    await gc.report([{ id: 'bb.ach.levels.24', percent: 95 }]);
    await gc.submit([]);
    await gc.report([]);
    gc.show('achievements');
    gc.show('leaderboards');
    expect(plugin.calls).toEqual([
      ['submit', [{ board: 'bb.endless.hard', value: 42 }]],
      ['report', [{ id: 'bb.ach.levels.24', percent: 95 }]],
      ['show', 'achievements'],
      ['show', 'leaderboards'],
    ]);
  });

  it('GC-08 plugin failures are swallowed', async () => {
    const plugin = new FakePlugin();
    plugin.fail = true;
    const gc = createNativeGameCenter(plugin);
    await expect(gc.submit([{ board: 'bb.levels.stars', value: 1 }])).resolves.toBeUndefined();
    await expect(gc.report([{ id: 'x', percent: 100 }])).resolves.toBeUndefined();
    expect(() => {
      gc.show('leaderboards');
    }).not.toThrow();
    await flush();
  });
});
