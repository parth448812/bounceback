import { describe, expect, it } from 'vitest';
import { THEME_IDS } from '../content/themes';
import { defaultSave, type Settings } from '../meta/save';
import type { Audio, CueId, MusicState, SoundPackId } from '../platform/types';
import { FakeAudioFocus } from '../platform/fake';
import { MENU_MUSIC, isMenuTrack, menuMusic } from '../content/menuMusic';
import { AudioDirector, HitChain, autoStartAudio, musicFor, packForTheme } from './audioDirector';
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
  beatClock(): null {
    return null;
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

  it('MUS-03 the picked track (Orbit by default) on menus and in game (danger builds, pause ducks), nothing at boot; settings apply on change; startup plays once on Home', () => {
    for (const s of ['HOME', 'LEVEL_MAP', 'SHOP', 'SETTINGS', 'RESULTS'] as const)
      expect(musicFor(s, false)).toEqual({ track: 'orbit', intensity: 0, duck: false });
    expect(musicFor('GAME', false)).toEqual({ track: 'orbit', intensity: 0, duck: false });
    expect(musicFor('GAME', true)).toEqual({ track: 'orbit', intensity: 1, duck: false });
    expect(musicFor('PAUSED', true)).toEqual({ track: 'orbit', intensity: 1, duck: true });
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
    expect(audio.music.at(-1)).toEqual({ track: 'orbit', intensity: 1, duck: false });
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
    expect(audio.music.at(-1)).toEqual({ track: 'orbit', intensity: 1, duck: false });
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

  it('MUS-05 the picked track plays on menus and in game', () => {
    expect(musicFor('HOME', false, 'bayou').track).toBe('bayou');
    expect(musicFor('SHOP', false, 'glowup').track).toBe('glowup');
    expect(musicFor('GAME', false, 'bayou').track).toBe('bayou');
    const { audio, d } = setup();
    d.apply('SETTINGS', false, settings({ menuTrack: 'lavalamp' }));
    expect(audio.music.at(-1)?.track).toBe('lavalamp');
    d.apply('SETTINGS', false, settings({ menuTrack: 'corner' }));
    expect(audio.music.at(-1)?.track).toBe('corner');
  });

  it('MUS-06 one track everywhere: Home → game → pause → Home never changes the track; Pulse is a pick and builds in danger', () => {
    expect(isMenuTrack('pulse')).toBe(true);
    expect(MENU_MUSIC.map((m) => m.id).slice(0, 2)).toEqual(['orbit', 'pulse']);
    expect(menuMusic('pulse').name).toBe('Pulse');
    const { audio, d } = setup();
    const s = settings({ menuTrack: 'island' });
    d.apply('HOME', false, s);
    d.apply('GAME', false, s);
    d.apply('GAME', true, s);
    d.apply('PAUSED', true, s);
    d.apply('HOME', false, s);
    expect(new Set(audio.music.map((m) => m.track))).toEqual(new Set(['island']));
    expect(audio.music.at(-1)).toEqual({ track: 'island', intensity: 0, duck: false });
    expect(musicFor('GAME', true, 'pulse')).toEqual({ track: 'pulse', intensity: 1, duck: false });
    expect(musicFor('PAUSED', false, 'pulse')).toEqual({
      track: 'pulse',
      intensity: 0,
      duck: true,
    });
  });

  it('MUS-08 audio starts at launch in the app with sound or music on; the chime plays once when Home appears', () => {
    const base = settings({ sound: false, music: false });
    expect(autoStartAudio(true, base)).toBe(false);
    expect(autoStartAudio(true, { ...base, sound: true })).toBe(true);
    expect(autoStartAudio(true, { ...base, music: true })).toBe(true);
    expect(autoStartAudio(false, { ...base, sound: true, music: true })).toBe(false);

    // Live before Home (launch, during the boot intro): the chime waits for Home.
    const a = setup();
    a.d.apply('BOOT', false, settings());
    a.d.unlocked('BOOT');
    expect(a.audio.played.some(([id]) => id === 'startup')).toBe(false);
    a.d.apply('HOME', false, settings());
    a.d.apply('SHOP', false, settings());
    a.d.apply('HOME', false, settings());
    a.d.unlocked('HOME');
    expect(a.audio.played.filter(([id]) => id === 'startup').length).toBe(1);
    // Sound off at that moment: no chime, and none later from Music alone.
    const b = setup();
    b.d.apply('BOOT', false, settings({ sound: false }));
    b.d.unlocked('BOOT');
    b.d.apply('HOME', false, settings({ sound: false }));
    expect(b.audio.played.some(([id]) => id === 'startup')).toBe(false);
  });
});
