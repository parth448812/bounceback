// Audio director (GDD §14, Tech Spec §7.6): turns screens, danger, the theme and the audio settings
// into calls on the platform audio, and plays game cues through the SFX gate with the musical-hit
// chain (each played hit of a turn is the next note of a dreamy Dmaj9 arpeggio).
import { DEFAULT_MENU_TRACK, type MenuTrackId } from '../content/menuMusic';
import type { ThemeId } from '../content/themes';
import type { Settings } from '../meta/save';
import type { Audio, MusicState, SfxId, SoundPackId } from '../platform/types';
import type { Screen } from './fsm';
import type { SfxGate } from './sfxGate';

/** Chain B (picked 2026-12-10): D F# A C# E in semitones above D5. */
export const CHAIN_STEPS: readonly number[] = [0, 4, 7, 11, 14];

/** Semitones of the n-th played hit of a turn: two octaves up, then the top octave cycles. */
export class HitChain {
  private n = 0;
  current(): number {
    const len = CHAIN_STEPS.length;
    const k = this.n < len * 2 ? this.n : len + ((this.n - len * 2) % len);
    return Math.floor(k / len) * 12 + (CHAIN_STEPS[k % len] ?? 0);
  }
  advance(): void {
    this.n++;
  }
  reset(): void {
    this.n = 0;
  }
}

const PACKS: Readonly<Record<ThemeId, SoundPackId>> = {
  midnight: 'glass',
  deepsea: 'glass',
  ember: 'glass',
  nebula: 'glass',
  aurora: 'glass',
  arctic: 'glass',
  sage: 'wood',
  sand: 'wood',
  lagoon: 'wood',
  peach: 'wood',
  evergreen: 'wood',
  citrus: 'wood',
  origami: 'paper',
  lilac: 'paper',
  candy: 'paper',
  synthwave: 'retro',
  'supporter-gilded': 'glass',
};

export function packForTheme(theme: ThemeId): SoundPackId {
  return PACKS[theme];
}

/**
 * The picked track everywhere but boot (MUS-06): moving between menus and a run never restarts it.
 * In a run danger sets intensity 1 (only Pulse reacts to it); paused, the track ducks.
 */
export function musicFor(
  screen: Screen,
  danger: boolean,
  menuTrack: MenuTrackId = DEFAULT_MENU_TRACK,
): MusicState {
  switch (screen) {
    case 'BOOT':
      return { track: null, intensity: 0, duck: false };
    case 'GAME':
      return { track: menuTrack, intensity: danger ? 1 : 0, duck: false };
    case 'PAUSED':
      return { track: menuTrack, intensity: danger ? 1 : 0, duck: true };
    default:
      return { track: menuTrack, intensity: 0, duck: false };
  }
}

/**
 * Start audio at launch, without a tap (MUS-08)? Only in the app (WKWebView may start audio
 * without a gesture; a browser may not) and only for a player who has Sound or Music on.
 */
export function autoStartAudio(isNative: boolean, s: Pick<Settings, 'sound' | 'music'>): boolean {
  return isNative && (s.sound || s.music);
}

export class AudioDirector {
  private readonly chain = new HitChain();
  private sig = '';
  private music: MusicState | null = null;
  private pack: SoundPackId | null = null;
  private volumes = '';
  private enabled: boolean | null = null;
  private sound = false;
  private startupPlayed = false;
  private live = false;
  private screen: Screen = 'BOOT';
  private otherAudio = false;

  constructor(
    private readonly audio: Audio,
    private readonly gate: SfxGate,
  ) {}

  /** Apply what should be heard now; only changes reach the platform audio. */
  apply(screen: Screen, danger: boolean, s: Settings): void {
    this.screen = screen;
    const sig = `${this.otherAudio}|${screen}|${danger}|${s.theme}|${s.sound}|${s.music}|${s.sfxVolume}|${s.musicVolume}|${s.menuTrack}`;
    if (sig === this.sig) return;
    this.sig = sig;
    this.sound = s.sound;
    this.maybeStartup();
    if (this.enabled !== s.sound) {
      this.enabled = s.sound;
      this.audio.setEnabled(s.sound);
    }
    const pack = packForTheme(s.theme);
    if (pack !== this.pack) {
      this.pack = pack;
      this.audio.setPack(pack);
    }
    const vol = `${s.sfxVolume}|${s.musicVolume}`;
    if (vol !== this.volumes) {
      this.volumes = vol;
      this.audio.setVolumes(s.sfxVolume / 10, s.musicVolume / 10);
    }
    const m: MusicState =
      s.music && !this.otherAudio
        ? musicFor(screen, danger, s.menuTrack)
        : { track: null, intensity: 0, duck: false };
    const p = this.music;
    if (!p || p.track !== m.track || p.intensity !== m.intensity || p.duck !== m.duck) {
      this.music = m;
      this.audio.setMusic(m);
    }
  }

  /** Another app is playing audio (iOS hint): our music steps aside, sound effects stay (MUS-04). */
  setOtherAudio(playing: boolean): void {
    this.otherAudio = playing;
  }

  /**
   * Audio is live (at launch or on a tap): the startup chime plays once, the first time audio is
   * live on Home with sound on, now or when Home appears (MUS-08).
   */
  unlocked(screen: Screen): void {
    this.live = true;
    this.screen = screen;
    this.maybeStartup();
  }

  private maybeStartup(): void {
    if (this.startupPlayed || !this.live || this.screen !== 'HOME') return;
    // Sound is read from the last applied settings; a launch with Sound off never chimes later.
    this.startupPlayed = true;
    if (this.sound) this.audio.play('startup');
  }

  /** A game cue: hits climb the chain (only played hits advance it); pops sit on its note. */
  cue(id: SfxId, now: number): void {
    if (id === 'hit') {
      if (this.gate.play('hit', now, this.chain.current())) this.chain.advance();
    } else if (id === 'pop') {
      this.gate.play('pop', now, this.chain.current());
    } else {
      this.gate.play(id, now);
    }
  }

  /** A turn ended or a new run started: the next hit starts the chain again. */
  turnEnded(): void {
    this.chain.reset();
  }
}
