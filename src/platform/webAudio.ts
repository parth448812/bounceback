// Web Audio engine (Tech Spec §7.6, GDD §14), used by both the web and the native adapters: WKWebView
// plays Web Audio under the app's AVAudioSession, which AppDelegate sets to `.ambient` (the silent
// switch mutes it and other apps' music keeps playing). The context is created on the first
// `unlock()` (at launch in the app, else the first gesture) and resumed by any later one; the
// theme's sound pack is rendered then and each track's instruments on its first tick.
import {
  TRACKS,
  TRACK_INSTRUMENTS,
  bankVoice,
  eventsBetween,
  renderBank,
  type MusicEvent,
} from './music';
import { seeded } from './instruments';
import {
  AUDIO_RATE,
  CUES,
  PACK_ROOM,
  VOICE_IDS,
  renderPack,
  voiceFor,
  type CueId,
  type SoundPackId,
  type VoiceId,
} from './soundPacks';
import type { Audio, BeatClock, MusicState } from './types';

interface BufferLike {
  getChannelData(ch: number): Float32Array;
}
interface NodeLike {
  connect(n: unknown): unknown;
}
interface ParamLike {
  value: number;
  setTargetAtTime(v: number, t: number, c: number): unknown;
}
interface GainLike extends NodeLike {
  gain: ParamLike;
}
export interface AudioContextLike {
  readonly state: string;
  readonly sampleRate: number;
  readonly currentTime: number;
  readonly destination: unknown;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  createBuffer(channels: number, length: number, rate: number): BufferLike;
  createBufferSource(): NodeLike & {
    buffer: unknown;
    playbackRate: { value: number };
    start(when?: number): void;
  };
  createGain(): GainLike;
  createStereoPanner(): NodeLike & { pan: { value: number } };
  createConvolver(): NodeLike & { buffer: unknown };
  createDelay(max?: number): NodeLike & { delayTime: { value: number } };
  createBiquadFilter(): NodeLike & { type: string; frequency: { value: number } };
  /** When the sample at `contextTime` reaches the speakers, in performance time (MUS-09). */
  getOutputTimestamp?: (() => { contextTime?: number; performanceTime?: number }) | undefined;
}
export interface Timer {
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(h: unknown): void;
}

export const MASTER_GAIN = 0.8;
/** How far ahead the music scheduler starts notes, and how often it runs. */
export const LOOKAHEAD_S = 0.3;
export const TICK_MS = 100;
const DUCK = 1 / 3;
const REVERB_S = 1.6;

export class WebAudioEngine implements Audio {
  private ctx: AudioContextLike | null = null;
  private tried = false;
  private enabled = false;
  private suspended = false;
  private sfxVol = 1;
  private musicVol = 1;
  private pack: SoundPackId = 'glass';
  private music: MusicState = { track: null, intensity: 0, duck: false };

  private sfxBus: GainLike | null = null;
  private musicBus: GainLike | null = null;
  private reverbIn: NodeLike | null = null;
  private reverbOut: GainLike | null = null;
  private echoIn: NodeLike | null = null;
  private echoOut: GainLike | null = null;
  private echoDelay: { delayTime: { value: number } } | null = null;
  private readonly voices = new Map<VoiceId, BufferLike>();
  private readonly bank = new Map<string, BufferLike>();
  private readonly bankInsts = new Set<string>();
  private readonly rendered = new Set<string>();

  private trackGain: GainLike | null = null;
  private trackStart = 0;
  private nextBeat = 0;
  private timerHandle: unknown = null;

  constructor(
    private readonly makeContext: () => AudioContextLike | null,
    private readonly timer: Timer,
  ) {}

  async unlock(): Promise<void> {
    if (!this.tried) {
      this.tried = true;
      try {
        this.ctx = this.makeContext();
      } catch {
        this.ctx = null;
      }
      if (this.ctx) this.build(this.ctx);
    }
    const ctx = this.ctx;
    // Safe to call often (MUS-07): a context iOS left 'suspended' or 'interrupted' (another app
    // took the audio) is resumed; a refused resume is retried by the next call. Never while the
    // app is backgrounded.
    if (ctx && ctx.state !== 'running' && !this.suspended) {
      try {
        await ctx.resume();
      } catch {
        // Still interrupted: the next tap, focus change or other-audio change tries again.
      }
    }
    if (ctx && this.music.track && !this.trackGain) this.startTrack(ctx);
    this.ensureTicking();
  }

  private build(ctx: AudioContextLike): void {
    const master = ctx.createGain();
    master.gain.value = MASTER_GAIN;
    master.connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfxVol;
    this.sfxBus.connect(master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicVol;
    this.musicBus.connect(master);

    // Reverb: a generated stereo impulse of decaying noise, at the context's own rate (a
    // ConvolverNode refuses an impulse at any other rate).
    const conv = ctx.createConvolver();
    const len = Math.round(REVERB_S * ctx.sampleRate);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      const r = seeded(17 + ch);
      for (let i = 0; i < len; i++) d[i] = (r() * 2 - 1) * Math.pow(1 - i / len, 3) * 0.5;
    }
    conv.buffer = ir;
    this.reverbOut = ctx.createGain();
    conv.connect(this.reverbOut);
    this.reverbOut.connect(master);
    this.reverbIn = conv;

    // Echo: a feedback delay with a low-pass in the loop.
    const inGain = ctx.createGain();
    const delay = ctx.createDelay(1);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3500;
    const fb = ctx.createGain();
    fb.gain.value = 0.35;
    inGain.connect(delay);
    delay.connect(lp);
    lp.connect(fb);
    fb.connect(delay);
    this.echoOut = ctx.createGain();
    lp.connect(this.echoOut);
    this.echoOut.connect(master);
    this.echoIn = inGain;
    this.echoDelay = delay;

    this.renderVoices(ctx);
  }

  private toBuffer(ctx: AudioContextLike, pcm: Float32Array): BufferLike {
    const b = ctx.createBuffer(1, pcm.length, AUDIO_RATE);
    b.getChannelData(0).set(pcm);
    return b;
  }

  private renderVoices(ctx: AudioContextLike): void {
    const v = renderPack(this.pack, AUDIO_RATE);
    for (const id of VOICE_IDS) this.voices.set(id, this.toBuffer(ctx, v[id]));
    const room = PACK_ROOM[this.pack];
    if (this.reverbOut) this.reverbOut.gain.value = 0.9 * room.reverb;
    if (this.echoOut) this.echoOut.gain.value = room.echo;
    if (this.echoDelay) this.echoDelay.delayTime.value = room.echoS;
  }

  private startVoice(
    ctx: AudioContextLike,
    buf: BufferLike,
    rate: number,
    when: number,
    gain: number,
    pan: number,
    send: number,
    echo: number,
    out: NodeLike,
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(g);
    g.connect(p);
    p.connect(out);
    if (send > 0 && this.reverbIn) {
      const s = ctx.createGain();
      s.gain.value = send;
      g.connect(s);
      s.connect(this.reverbIn);
    }
    if (echo > 0 && this.echoIn) {
      const e = ctx.createGain();
      e.gain.value = echo;
      g.connect(e);
      e.connect(this.echoIn);
    }
    src.start(Math.max(when, ctx.currentTime));
  }

  play(id: CueId, semitones = 0): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || !this.enabled || this.suspended || ctx.state !== 'running') return;
    if (this.sfxVol <= 0) return;
    const now = ctx.currentTime;
    const echo = PACK_ROOM[this.pack].echo > 0 ? 0.6 * this.sfxVol : 0;
    for (const n of CUES[id]) {
      const midi = n.midi === undefined ? undefined : n.midi + semitones;
      const { voice, rate } = voiceFor(n.voice, midi);
      const buf = this.voices.get(voice);
      if (!buf) continue;
      this.startVoice(
        ctx,
        buf,
        rate,
        now + n.at,
        n.gain,
        n.pan,
        n.send * this.sfxVol,
        n.send * echo,
        bus,
      );
    }
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
  }

  setPack(id: SoundPackId): void {
    if (id === this.pack) return;
    this.pack = id;
    if (this.ctx) this.renderVoices(this.ctx);
  }

  setVolumes(sfx: number, music: number): void {
    this.sfxVol = Math.min(1, Math.max(0, sfx));
    this.musicVol = Math.min(1, Math.max(0, music));
    if (this.sfxBus) this.sfxBus.gain.value = this.sfxVol;
    if (this.musicBus) this.musicBus.gain.value = this.musicVol;
  }

  beatClock(): BeatClock | null {
    const ctx = this.ctx;
    const track = this.music.track;
    if (!ctx || !track || !this.trackGain || ctx.state !== 'running' || this.musicVol <= 0)
      return null;
    // Map the track's start from context time to performance time through the output stamp, so
    // the beat lands when it is heard; without one, assume no output latency.
    const st = ctx.getOutputTimestamp?.();
    const ctxT = typeof st?.contextTime === 'number' ? st.contextTime : ctx.currentTime;
    const perfT = typeof st?.performanceTime === 'number' ? st.performanceTime : performance.now();
    return { bpm: TRACKS[track].bpm, origin: perfT + (this.trackStart - ctxT) * 1000 };
  }

  setMusic(m: MusicState): void {
    const prev = this.music;
    this.music = { ...m };
    const ctx = this.ctx;
    if (!ctx) return;
    if (m.track !== prev.track) {
      if (this.trackGain) this.trackGain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
      this.trackGain = null;
      if (m.track) this.startTrack(ctx);
    } else if (this.trackGain && m.duck !== prev.duck) {
      this.trackGain.gain.setTargetAtTime(m.duck ? DUCK : 1, ctx.currentTime, 0.15);
    }
    this.ensureTicking();
  }

  private startTrack(ctx: AudioContextLike): void {
    if (!this.musicBus) return;
    const g = ctx.createGain();
    g.gain.value = this.music.duck ? DUCK : 1;
    g.connect(this.musicBus);
    this.trackGain = g;
    this.trackStart = ctx.currentTime + 0.1;
    this.nextBeat = 0;
  }

  private ensureTicking(): void {
    if (!this.ctx || this.timerHandle !== null || this.suspended || !this.music.track) return;
    this.timerHandle = this.timer.setTimeout(() => {
      this.tick();
    }, TICK_MS);
  }

  private tick(): void {
    this.timerHandle = null;
    const ctx = this.ctx;
    const track = this.music.track;
    const out = this.trackGain;
    if (!ctx || this.suspended || !track || !out) return;
    // The track's instruments render on its first tick, not inside the unlocking tap, and only
    // the ones not in the bank yet (each menu pick adds its own few).
    if (!this.rendered.has(track)) {
      this.rendered.add(track);
      const missing = TRACK_INSTRUMENTS[track].filter((i) => !this.bankInsts.has(i));
      for (const i of missing) this.bankInsts.add(i);
      if (missing.length > 0)
        for (const [key, pcm] of renderBank(AUDIO_RATE, missing))
          this.bank.set(key, this.toBuffer(ctx, pcm));
    }
    if (ctx.state === 'running') {
      const spb = 60 / TRACKS[track].bpm;
      const now = ctx.currentTime;
      const nowBeat = (now - this.trackStart) / spb;
      // After a stall (backgrounded, slow frame) skip ahead rather than play a burst of notes.
      if (this.nextBeat < nowBeat - 1) this.nextBeat = Math.max(0, nowBeat);
      const toBeat = (now + LOOKAHEAD_S - this.trackStart) / spb;
      if (toBeat > this.nextBeat) {
        if (this.musicVol > 0) {
          const scratch: MusicEvent[] = [];
          eventsBetween(track, this.nextBeat, toBeat, this.music.intensity, scratch);
          const duck = this.music.duck ? DUCK : 1;
          for (const e of scratch) this.playNote(ctx, e, this.trackStart + e.beat * spb, out, duck);
        }
        this.nextBeat = toBeat;
      }
    }
    this.ensureTicking();
  }

  private playNote(
    ctx: AudioContextLike,
    e: MusicEvent,
    when: number,
    out: NodeLike,
    duck: number,
  ): void {
    const { key, rate } = bankVoice(e.inst, e.midi);
    const buf = this.bank.get(key);
    if (!buf) return;
    this.startVoice(ctx, buf, rate, when, e.gain, e.pan, e.send * this.musicVol * duck, 0, out);
  }

  /** App backgrounded: stop the audio clock and the scheduler. */
  async suspend(): Promise<void> {
    this.suspended = true;
    if (this.timerHandle !== null) this.timer.clearTimeout(this.timerHandle);
    this.timerHandle = null;
    if (this.ctx) await this.ctx.suspend();
  }

  async resume(): Promise<void> {
    this.suspended = false;
    if (this.ctx) await this.ctx.resume();
    this.ensureTicking();
  }
}

/** The browser's AudioContext, or null where Web Audio is missing. */
export function browserAudioContext(): AudioContextLike | null {
  const w = globalThis as { AudioContext?: new () => AudioContextLike };
  return w.AudioContext ? new w.AudioContext() : null;
}
