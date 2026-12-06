import { describe, expect, it } from 'vitest';
import { SFX_RATE } from './synth';
import { WebAudioSfx, type AudioContextLike } from './webAudio';

class FakeCtx implements AudioContextLike {
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  sampleRate = 22050;
  readonly destination = { id: 'dest' };
  readonly started: number[] = [];
  buffers = 0;
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.state = 'suspended';
    return Promise.resolve();
  }
  readonly rates: number[] = [];
  createBuffer(_ch: number, length: number, rate: number) {
    this.buffers++;
    this.rates.push(rate);
    const data = new Float32Array(length);
    return { length, sampleRate: rate, getChannelData: () => data };
  }
  createBufferSource() {
    const src = {
      buffer: null as unknown,
      connect: () => undefined,
      start: () => {
        this.started.push(this.started.length);
      },
    };
    return src;
  }
  createGain() {
    return { gain: { value: 1 }, connect: () => undefined };
  }
}

describe('Web Audio SFX adapter (Tech Spec §7.6)', () => {
  it('SFX-03 plays nothing before unlock or while disabled; unlock resumes the context and builds every buffer once', async () => {
    const ctx = new FakeCtx();
    let made = 0;
    const a = new WebAudioSfx(() => {
      made++;
      return ctx;
    });
    a.setEnabled(true);
    a.play('hit');
    expect(ctx.started).toEqual([]);
    expect(made).toBe(0);
    await a.unlock();
    expect(ctx.state).toBe('running');
    expect(ctx.buffers).toBe(12);
    expect(new Set(ctx.rates)).toEqual(new Set([SFX_RATE]));
    a.play('hit');
    a.play('boom');
    expect(ctx.started.length).toBe(2);
    a.setEnabled(false);
    a.play('hit');
    expect(ctx.started.length).toBe(2);
    await a.unlock();
    expect(made).toBe(1);
    expect(ctx.buffers).toBe(12);
    a.setEnabled(true);
    await a.suspend();
    expect(ctx.state).toBe('suspended');
    a.play('hit');
    expect(ctx.started.length).toBe(2);
    await a.resume();
    a.play('hit');
    expect(ctx.started.length).toBe(3);
  });

  it('SFX-03 a missing Web Audio API leaves the adapter silent instead of throwing', async () => {
    const a = new WebAudioSfx(() => null);
    a.setEnabled(true);
    await a.unlock();
    expect(() => {
      a.play('pop');
    }).not.toThrow();
  });
});
