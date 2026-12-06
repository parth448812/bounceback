// Web Audio SFX player (Tech Spec §7.6), used by both the web and the native adapters: WKWebView
// plays Web Audio under the app's AVAudioSession, which AppDelegate sets to `.ambient` (the
// silent switch mutes it). The context is created and resumed on the first user gesture
// (`unlock`), and every sound is rendered once then (src/platform/synth.ts).
import { SFX, SFX_IDS, SFX_RATE, renderSfx } from './synth';
import type { Audio, SfxId } from './types';

interface BufferLike {
  getChannelData(ch: number): Float32Array;
}
interface NodeLike {
  connect(n: unknown): unknown;
}
export interface AudioContextLike {
  readonly state: string;
  readonly sampleRate: number;
  readonly destination: unknown;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  createBuffer(channels: number, length: number, rate: number): BufferLike;
  createBufferSource(): NodeLike & { buffer: unknown; start(): void };
  createGain(): NodeLike & { gain: { value: number } };
}

export const MASTER_GAIN = 0.8;

export class WebAudioSfx implements Audio {
  private ctx: AudioContextLike | null = null;
  private tried = false;
  private out: NodeLike | null = null;
  private readonly buffers = new Map<SfxId, BufferLike>();
  private enabled = false;
  private suspended = false;

  constructor(private readonly makeContext: () => AudioContextLike | null) {}

  async unlock(): Promise<void> {
    if (!this.tried) {
      this.tried = true;
      try {
        this.ctx = this.makeContext();
      } catch {
        this.ctx = null;
      }
      const ctx = this.ctx;
      if (ctx) {
        const g = ctx.createGain();
        g.gain.value = MASTER_GAIN;
        g.connect(ctx.destination);
        this.out = g;
        for (const id of SFX_IDS) {
          // Rendered at 22.05 kHz (the GDD §14 budget); Web Audio resamples on playback.
          const pcm = renderSfx(SFX[id], SFX_RATE);
          const b = ctx.createBuffer(1, pcm.length, SFX_RATE);
          b.getChannelData(0).set(pcm);
          this.buffers.set(id, b);
        }
      }
    }
    if (this.ctx && this.ctx.state !== 'running' && !this.suspended) await this.ctx.resume();
  }

  play(id: SfxId): void {
    const ctx = this.ctx;
    if (!ctx || !this.enabled || this.suspended || ctx.state !== 'running') return;
    const b = this.buffers.get(id);
    if (!b || !this.out) return;
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.connect(this.out);
    src.start();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
  }

  /** App backgrounded: stop the audio clock. */
  async suspend(): Promise<void> {
    this.suspended = true;
    if (this.ctx) await this.ctx.suspend();
  }

  async resume(): Promise<void> {
    this.suspended = false;
    if (this.ctx) await this.ctx.resume();
  }
}

/** The browser's AudioContext, or null where Web Audio is missing. */
export function browserAudioContext(): AudioContextLike | null {
  const w = globalThis as { AudioContext?: new () => AudioContextLike };
  return w.AudioContext ? new w.AudioContext() : null;
}
