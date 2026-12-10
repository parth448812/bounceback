import { describe, expect, it } from 'vitest';
import { THEME_IDS } from '../content/themes';
import { defaultSave, type Settings } from '../meta/save';
import type { Audio, CueId, MusicState, SoundPackId } from '../platform/types';
import { FakeAudioFocus } from '../platform/fake';
import { AudioDirector, HitChain, musicFor, packForTheme } from './audioDirector';
import { SFX_MIN_GAP_MS, SfxGate } from './sfxGate';

class RecAudio implements Audio {
  played: [CueId, number][] = [];
  music: MusicState[] = [];
  packs: SoundPackId[] = [];
  volumes: [number, number][] = [];
  enabled: boolean[] = [];
  unlock(): Promise<void> {
    return Promise.resolve();
  }
  play(id: CueId, semis = 0): void {
    this.played.push([id, semis]);
  }
  setEnabled(on: boolean): void {
    this.enabled.push(on);
  }
  setPack(id: SoundPackId): void {
    this.packs.push(id);
  }
  setMusic(m: MusicState): void {
    this.music.push(m);
  }
  setVolumes(sfx: number, music: number): void {
    this.volumes.push([sfx, music]);
  }
}

const settings = (patch: Partial<Settings> = {}): Settings => ({
  ...defaultSave('2026-12-10T00:00:00.000Z').settings,
  sound: true,
  music: true,
  ...patch,
});

function setup() {
  const audio = new RecAudio();
  let on = true;
  const gate = new SfxGate(audio, () => on);
  const d = new AudioDirector(audio, gate);
  return { audio, d, setOn: (v: boolean) => (on = v) };
}

describe('audio director (GDD §14)', () => {
  it('SFX-05 the dreamy chain climbs two octaves then cycles the top; only played hits advance it; a turn resets it; every theme has a pack', () => {
    const c = new HitChain();
    const seq: number[] = [];
    for (let i = 0; i < 15; i++) {
      seq.push(c.current());
      c.advance();
    }
    expect(seq).toEqual([0, 4, 7, 11, 14, 12, 16, 19, 23, 26, 12, 16, 19, 23, 26]);
    c.reset();
    expect(c.current()).toBe(0);

    const { audio, d } = setup();
    d.cue('hit', 1000);
    d.cue('hit', 1001); // dropped by the gap: doesn't advance
    d.cue('hit', 1000 + SFX_MIN_GAP_MS.hit);
    d.cue('pop', 1100);
    expect(audio.played).toEqual([
      ['hit', 0],
      ['hit', 4],
      ['pop', 7],
    ]);
    d.turnEnded();
    d.cue('hit', 2000);
    expect(audio.played.at(-1)).toEqual(['hit', 0]);
    d.cue('coin', 2001);
    expect(audio.played.at(-1)).toEqual(['coin', 0]);

    const packs = new Set(THEME_IDS.map(packForTheme));
    expect(packs).toEqual(new Set(['glass', 'wood', 'paper', 'retro']));
    expect(packForTheme('midnight')).toBe('glass');
    expect(packForTheme('sage')).toBe('wood');
    expect(packForTheme('sand')).toBe('wood');
    expect(packForTheme('origami')).toBe('paper');
    expect(packForTheme('synthwave')).toBe('retro');
  });

  it('MUS-03 Orbit on menus, Pulse in game (danger builds, pause ducks), nothing at boot; settings apply on change; startup plays once on Home', () => {
    for (const s of ['HOME', 'LEVEL_MAP', 'SHOP', 'SETTINGS', 'RESULTS'] as const)
      expect(musicFor(s, false)).toEqual({ track: 'orbit', intensity: 0, duck: false });
    expect(musicFor('GAME', false)).toEqual({ track: 'pulse', intensity: 0, duck: false });
    expect(musicFor('GAME', true)).toEqual({ track: 'pulse', intensity: 1, duck: false });
    expect(musicFor('PAUSED', true)).toEqual({ track: 'pulse', intensity: 1, duck: true });
    expect(musicFor('BOOT', false).track).toBeNull();

    const { audio, d } = setup();
    d.apply('HOME', false, settings({ theme: 'sage', sfxVolume: 5, musicVolume: 3 }));
    expect(audio.packs).toEqual(['wood']);
    expect(audio.volumes).toEqual([[0.5, 0.3]]);
    expect(audio.enabled).toEqual([true]);
    expect(audio.music).toEqual([{ track: 'orbit', intensity: 0, duck: false }]);
    // Nothing changed: no calls.
    d.apply('HOME', false, settings({ theme: 'sage', sfxVolume: 5, musicVolume: 3 }));
    d.apply('SHOP', false, settings({ theme: 'sage', sfxVolume: 5, musicVolume: 3 }));
    expect(audio.music.length).toBe(1);
    expect(audio.packs.length).toBe(1);
    expect(audio.volumes.length).toBe(1);
    d.apply('GAME', true, settings({ theme: 'sage', sfxVolume: 5, musicVolume: 3 }));
    expect(audio.music.at(-1)).toEqual({ track: 'pulse', intensity: 1, duck: false });
    // Music off: no track.
    d.apply('GAME', true, settings({ theme: 'sage', music: false }));
    expect(audio.music.at(-1)?.track).toBeNull();
    expect(audio.volumes.at(-1)).toEqual([0.8, 0.6]);

    // Startup chime once, only on Home with sound on.
    const h = setup();
    h.d.apply('HOME', false, settings());
    h.d.unlocked('HOME');
    h.d.unlocked('HOME');
    expect(h.audio.played.filter(([id]) => id === 'startup').length).toBe(1);
    const g = setup();
    g.d.apply('GAME', false, settings());
    g.d.unlocked('GAME');
    const q = setup();
    q.setOn(false);
    q.d.apply('HOME', false, settings({ sound: false }));
    q.d.unlocked('HOME');
    expect([...g.audio.played, ...q.audio.played].some(([id]) => id === 'startup')).toBe(false);
  });

  it('MUS-04 while another app plays audio our music is off and effects still play; it comes back after', async () => {
    const { audio, d } = setup();
    d.apply('HOME', false, settings());
    expect(audio.music.at(-1)?.track).toBe('orbit');
    d.setOtherAudio(true);
    d.apply('HOME', false, settings());
    expect(audio.music.at(-1)?.track).toBeNull();
    d.apply('GAME', true, settings());
    expect(audio.music.at(-1)?.track).toBeNull();
    d.cue('coin', 0);
    expect(audio.played.at(-1)).toEqual(['coin', 0]);
    d.setOtherAudio(false);
    d.apply('GAME', true, settings());
    expect(audio.music.at(-1)).toEqual({ track: 'pulse', intensity: 1, duck: false });
    // With Music switched off, the other app stopping never starts ours; the setting is untouched.
    const off = settings({ music: false });
    d.setOtherAudio(true);
    d.apply('HOME', false, off);
    d.setOtherAudio(false);
    d.apply('HOME', false, off);
    expect(audio.music.at(-1)?.track).toBeNull();
    expect(off.music).toBe(false);
    const focus = new FakeAudioFocus();
    expect(await focus.otherAudioPlaying()).toBe(false);
  });

  it('MUS-05 the picked menu track plays on menus; the game keeps Pulse', () => {
    expect(musicFor('HOME', false, 'bayou').track).toBe('bayou');
    expect(musicFor('SHOP', false, 'glowup').track).toBe('glowup');
    expect(musicFor('GAME', false, 'bayou').track).toBe('pulse');
    const { audio, d } = setup();
    d.apply('SETTINGS', false, settings({ menuTrack: 'lavalamp' }));
    expect(audio.music.at(-1)?.track).toBe('lavalamp');
    d.apply('SETTINGS', false, settings({ menuTrack: 'corner' }));
    expect(audio.music.at(-1)?.track).toBe('corner');
  });
});
