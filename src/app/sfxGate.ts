// SFX policy (Tech Spec §7.6): a busy shot fires hundreds of hits a second, so each sound has a
// minimum gap and at most MAX_VOICES play at once. Nothing plays with Sound off.
import type { SfxId } from '../platform/types';

export const MAX_VOICES = 8;
/** How long a voice counts against the cap. */
export const VOICE_MS = 250;

export const SFX_MIN_GAP_MS: Readonly<Record<SfxId, number>> = {
  hit: 45,
  pop: 40,
  boing: 60,
  ring: 50,
  coin: 50,
  laser: 80,
  boom: 120,
  boost: 70,
  split: 60,
  portal: 70,
  core: 300,
  ability: 300,
};

export class SfxGate {
  private readonly last = new Map<SfxId, number>();
  private readonly voices = new Float64Array(MAX_VOICES).fill(Number.NEGATIVE_INFINITY);

  constructor(
    private readonly audio: { play(id: SfxId, semitones?: number): void },
    private readonly enabled: () => boolean,
  ) {}

  /** Plays `id` (pitched by `semitones`) unless its gap or the voice cap drops it; true if played. */
  play(id: SfxId, now: number, semitones = 0): boolean {
    if (!this.enabled()) return false;
    const last = this.last.get(id) ?? Number.NEGATIVE_INFINITY;
    if (now - last < SFX_MIN_GAP_MS[id]) return false;
    let slot = -1;
    for (let i = 0; i < MAX_VOICES; i++) {
      if (now - (this.voices[i] ?? 0) >= VOICE_MS) {
        slot = i;
        break;
      }
    }
    if (slot < 0) return false;
    this.voices[slot] = now;
    this.last.set(id, now);
    this.audio.play(id, semitones);
    return true;
  }
}
