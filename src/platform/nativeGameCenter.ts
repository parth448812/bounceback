// GameCenter port over the local Swift `GameCenter` plugin (ios/App/App/GameCenterPlugin.swift,
// GameKit; Tech Spec §7.6, ADR 0012). Pure mapping, unit-tested with a fake plugin (GC-08).
// Game Center is never required to play, so every failure resolves quietly.
import type { GameCenter, GcPlayer } from './types';

/** The Swift plugin's JS surface (`registerPlugin<NativeGameCenterPlugin>('GameCenter')`). */
export interface NativeGameCenterPlugin {
  signIn(): Promise<{ alias: string | null }>;
  submit(o: { scores: { board: string; value: number }[] }): Promise<void>;
  report(o: { progress: { id: string; percent: number }[] }): Promise<void>;
  show(o: { view: 'leaderboards' | 'achievements' }): Promise<void>;
  addListener(event: 'player', cb: (e: { alias: string | null }) => void): Promise<unknown>;
}

const player = (alias: string | null | undefined): GcPlayer | null =>
  typeof alias === 'string' && alias !== '' ? { alias } : null;

export function createNativeGameCenter(plugin: NativeGameCenterPlugin): GameCenter {
  return {
    available: () => true,
    signIn: () =>
      plugin.signIn().then(
        (r) => player(r.alias),
        () => null,
      ),
    onPlayer: (cb) => {
      void plugin
        .addListener('player', (e) => {
          cb(player(e.alias));
        })
        .catch(() => undefined);
    },
    submit: (scores) =>
      scores.length === 0 ? Promise.resolve() : plugin.submit({ scores }).catch(() => undefined),
    report: (progress) =>
      progress.length === 0
        ? Promise.resolve()
        : plugin.report({ progress }).catch(() => undefined),
    show: (view) => {
      void plugin.show({ view }).catch(() => undefined);
    },
  };
}
