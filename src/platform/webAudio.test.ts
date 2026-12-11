import { describe, expect, it } from 'vitest';
import { TRACKS } from './music';
import { AUDIO_RATE, CUES, PACK_IDS, VOICE_IDS } from './soundPacks';
import { LOOKAHEAD_S, WebAudioEngine, type AudioContextLike } from './webAudio';

interface Param {
  value: number;
  targets: number[];
  setTargetAtTime(v: number, t: number, c: number): void;
}
const param = (value: number): Param => ({
  value,
  targets: [],
  setTargetAtTime(v: number) {
    this.targets.push(v);
  },
});
interface Source {
  buffer: unknown;
  playbackRate: Param;
  when: number;
}

class FakeCtx implements AudioContextLike {
  state: 'suspended' | 'running' | 'closed' | 'interrupted' = 'suspended';
  refuse = false;
  resumes = 0;
  sampleRate = 44100;
  currentTime = 0;
  /** What `getOutputTimestamp` reports (MUS-09); unset = the method is missing. */
  stamp: { contextTime: number; performanceTime: number } | null = null;
  readonly destination = { id: 'dest' };
  readonly started: Source[] = [];
  readonly gains: Param[] = [];
  buffers = 0;
  readonly rates: number[] = [];
  get getOutputTimestamp() {
    const st = this.stamp;
    return st ? () => st : undefined;
  }
  resume(): Promise<void> {
    this.resumes++;
    if (this.refuse) return Promise.reject(new Error('InvalidStateError'));
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.state = 'suspended';
    return Promise.resolve();
  }
  createBuffer(_ch: number, length: number, rate: number) {
    this.buffers++;
    this.rates.push(rate);
    const data = new Float32Array(length);
    return { length, sampleRate: rate, getChannelData: () => data };
  }
  createBufferSource() {
    const src = {
      buffer: null as unknown,
      playbackRate: param(1),
      when: -1,
      connect: () => undefined,
      start: (when = 0) => {
        src.when = when;
        this.started.push(src);
      },
    };
    return src;
  }
  createGain() {
    const g = { gain: param(1), connect: () => undefined };
    this.gains.push(g.gain);
    return g;
  }
  createStereoPanner() {
    return { pan: param(0), connect: () => undefined };
  }
  createConvolver() {
    return { buffer: null as unknown, connect: () => undefined };
  }
  createDelay() {
    return { delayTime: param(0), connect: () => undefined };
  }
  createBiquadFilter() {
    return { type: 'lowpass', frequency: param(350), connect: () => undefined };
  }
}

class FakeTimer {
  private q: (() => void)[] = [];
  setTimeout(cb: () => void): unknown {
    this.q.push(cb);
    return cb;
  }
  clearTimeout(h: unknown): void {
    this.q = this.q.filter((c) => c !== h);
  }
  /** Run what is due now (each callback may queue the next one). */
  run(): void {
    const due = this.q;
    this.q = [];
    for (const cb of due) cb();
  }
  get pending(): number {
    return this.q.length;
  }
}

function setup() {
  const ctx = new FakeCtx();
  const timer = new FakeTimer();
  let made = 0;
  const a = new WebAudioEngine(() => {
    made++;
    return ctx;
  }, timer);
  return { ctx, timer, a, made: () => made };
}

describe('Web Audio engine (Tech Spec §7.6)', () => {
  it('SFX-03 nothing plays before unlock, while disabled, at volume 0 or suspended; unlock renders once; cues are pitched and scheduled', async () => {
    const { ctx, a, made } = setup();
    a.setEnabled(true);
    a.setVolumes(1, 1);
    a.play('hit');
    expect(ctx.started).toEqual([]);
    expect(made()).toBe(0);
    await a.unlock();
    expect(ctx.state).toBe('running');
    const rendered = ctx.buffers;
    // The pack's voices and the reverb impulse (the music bank waits for the first music tick).
    expect(rendered).toBe(VOICE_IDS.length + 1);
    expect(ctx.rates).toContain(AUDIO_RATE);

    ctx.currentTime = 5;
    a.play('hit');
    expect(ctx.started.length).toBe(CUES.hit.length);
    expect(ctx.started[0]?.when).toBeCloseTo(5 + (CUES.hit[0]?.at ?? 0));
    expect(ctx.started[0]?.playbackRate.value).toBeCloseTo(1);
    a.play('hit', 4);
    expect(ctx.started.at(-1)?.playbackRate.value).toBeCloseTo(2 ** (4 / 12));
    // 26 semitones up plays from the high note (an octave up), never more than ~1.5 octaves of shift.
    a.play('hit', 26);
    expect(ctx.started.at(-1)?.playbackRate.value).toBeCloseTo(2 ** (14 / 12));
    const n = ctx.started.length;
    a.play('core');
    expect(ctx.started.length).toBe(n + CUES.core.length);
    const last = ctx.started.at(-1)?.when ?? 0;
    expect(last).toBeGreaterThan(5);

    const before = ctx.started.length;
    a.setEnabled(false);
    a.play('hit');
    a.setEnabled(true);
    a.setVolumes(0, 1);
    a.play('hit');
    expect(ctx.started.length).toBe(before);
    a.setVolumes(1, 1);
    await a.suspend();
    a.play('hit');
    expect(ctx.started.length).toBe(before);
    await a.resume();
    a.play('hit');
    expect(ctx.started.length).toBe(before + 1);

    // A second unlock doesn't make or render anything again; the same pack doesn't re-render.
    await a.unlock();
    a.setPack('glass');
    expect(made()).toBe(1);
    expect(ctx.buffers).toBe(rendered);
    // A new pack renders its voices only.
    a.setPack(PACK_IDS[1] ?? 'wood');
    expect(ctx.buffers).toBe(rendered + VOICE_IDS.length);
  });

  it('SFX-03 a missing Web Audio API leaves the engine silent instead of throwing', async () => {
    const a = new WebAudioEngine(() => null, new FakeTimer());
    a.setEnabled(true);
    a.setMusic({ track: 'orbit', intensity: 0, duck: false });
    await a.unlock();
    expect(() => {
      a.play('pop');
      a.setPack('retro');
    }).not.toThrow();
  });

  it('MUS-02 music is scheduled ahead in exact context time, switches tracks with a fade, ducks, and stops while off or suspended', async () => {
    const { ctx, timer, a } = setup();
    a.setVolumes(1, 1);
    a.setMusic({ track: 'orbit', intensity: 0, duck: false });
    timer.run();
    expect(ctx.started).toEqual([]); // nothing before unlock
    a.setVolumes(1, 0);
    await a.unlock();
    ctx.currentTime = 1;
    timer.run();
    expect(ctx.started).toEqual([]); // music volume 0
    a.setVolumes(1, 1);
    ctx.currentTime = 3; // bar 2 starts inside the next window
    timer.run();
    const first = ctx.started.length;
    expect(first).toBeGreaterThan(0);
    for (const s of ctx.started) {
      expect(s.when).toBeGreaterThanOrEqual(3);
      expect(s.when).toBeLessThanOrEqual(3 + LOOKAHEAD_S + 0.2);
    }
    // Later ticks schedule only new notes.
    const spb = 60 / TRACKS.orbit.bpm;
    let lastWhen = Math.max(...ctx.started.map((s) => s.when));
    for (let i = 0; i < 40; i++) {
      ctx.currentTime += 0.1;
      const k = ctx.started.length;
      timer.run();
      for (const s of ctx.started.slice(k)) {
        expect(s.when).toBeGreaterThanOrEqual(lastWhen - 1e-9);
        expect(s.when).toBeLessThanOrEqual(ctx.currentTime + LOOKAHEAD_S + 0.2);
      }
      lastWhen = Math.max(lastWhen, ...ctx.started.map((s) => s.when));
    }
    expect(lastWhen).toBeGreaterThan(3 + 3 * spb);

    // Switching tracks fades the old track's gain to 0 and starts the new one.
    const gainsBefore = ctx.gains.length;
    a.setMusic({ track: 'pulse', intensity: 0, duck: false });
    expect(ctx.gains.slice(0, gainsBefore).some((g) => g.targets.includes(0))).toBe(true);
    expect(ctx.gains.length).toBeGreaterThan(gainsBefore);
    const trackGain = ctx.gains.at(-1);
    a.setMusic({ track: 'pulse', intensity: 0, duck: true });
    expect(trackGain?.targets.at(-1)).toBeCloseTo(1 / 3);
    a.setMusic({ track: 'pulse', intensity: 0, duck: false });
    expect(trackGain?.targets.at(-1)).toBeCloseTo(1);

    // Off: no new notes.
    a.setMusic({ track: null, intensity: 0, duck: false });
    let k = ctx.started.length;
    for (let i = 0; i < 10; i++) {
      ctx.currentTime += 0.1;
      timer.run();
    }
    expect(ctx.started.length).toBe(k);
    a.setMusic({ track: 'orbit', intensity: 0, duck: false });
    await a.suspend();
    k = ctx.started.length;
    timer.run();
    ctx.currentTime += 1;
    timer.run();
    expect(ctx.started.length).toBe(k);
    expect(timer.pending).toBe(0);
    await a.resume();
    for (let i = 0; i < 30; i++) {
      ctx.currentTime += 0.1;
      timer.run();
    }
    expect(ctx.started.length).toBeGreaterThan(k);
  });

  it("MUS-09 beatClock gives the playing track's bpm and when its beat 0 sounds, in performance time", async () => {
    const { ctx, a } = setup();
    expect(a.beatClock()).toBeNull(); // no context yet
    a.setVolumes(1, 1);
    a.setMusic({ track: 'orbit', intensity: 0, duck: false });
    expect(a.beatClock()).toBeNull(); // still locked
    ctx.stamp = { contextTime: 2, performanceTime: 5000 };
    await a.unlock(); // the track starts 0.1 s after now (currentTime 0)
    const orbit = TRACKS.orbit.bpm;
    expect(a.beatClock()).toEqual({ bpm: orbit, origin: 5000 + (0.1 - 2) * 1000 });
    // Silent music has no beat to follow.
    a.setVolumes(1, 0);
    expect(a.beatClock()).toBeNull();
    a.setVolumes(1, 1);
    // A new track restarts the grid.
    ctx.currentTime = 4;
    a.setMusic({ track: 'glowup', intensity: 0, duck: false });
    expect(a.beatClock()).toEqual({ bpm: TRACKS.glowup.bpm, origin: 5000 + (4.1 - 2) * 1000 });
    a.setMusic({ track: null, intensity: 0, duck: false });
    expect(a.beatClock()).toBeNull();
  });

  it('MUS-07 an interrupted context is resumed by the next unlock; a refused resume is retried; never while backgrounded', async () => {
    const { ctx, a, made } = setup();
    await a.unlock();
    expect(ctx.state).toBe('running');
    // iOS interrupted us (another app took the audio): the next unlock brings it back.
    ctx.state = 'interrupted';
    ctx.refuse = true;
    await expect(a.unlock()).resolves.toBeUndefined();
    expect(ctx.state).toBe('interrupted');
    ctx.refuse = false;
    await a.unlock();
    expect(ctx.state).toBe('running');
    expect(made()).toBe(1);
    // Backgrounded: unlock (a stray gesture or focus event) must not wake it.
    await a.suspend();
    const before = ctx.resumes;
    await a.unlock();
    expect(ctx.resumes).toBe(before);
    expect(ctx.state).toBe('suspended');
    await a.resume();
    expect(ctx.state).toBe('running');
    // Running already: unlock doesn't call resume again.
    const n = ctx.resumes;
    await a.unlock();
    expect(ctx.resumes).toBe(n);
  });
});
