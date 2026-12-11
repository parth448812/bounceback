// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { TRAILS } from '../content/cosmetics';
import {
  FLICK_TAU,
  KICK_MAX,
  ORBIT_PERIODS,
  kickOrbit,
  kickTurns,
  pinBeat,
  trailDots,
} from './orbitMotion';

const trail = (id: string) => {
  const t = TRAILS.find((x) => x.id === id);
  if (!t) throw new Error(id);
  return t;
};

describe('Home orbit motion (Tech Spec §7.5)', () => {
  it('UI-64 kickTurns: the speed the flick adds over the orbit, times FLICK_TAU, clamped', () => {
    const base = 1 / ORBIT_PERIODS[0];
    expect(kickTurns(1, 0)).toBeCloseTo((1 - base) * FLICK_TAU, 6);
    // No faster than the orbit already turns: nothing.
    expect(kickTurns(base / 2, 0)).toBe(0);
    // Against the spin: backwards, more than the base so it really reverses for a moment.
    const back = kickTurns(-1, 1);
    expect(back).toBeLessThan(0);
    expect(Math.abs(back)).toBeCloseTo((1 + 1 / ORBIT_PERIODS[1]) * FLICK_TAU, 6);
    // A wild flick is capped.
    expect(kickTurns(40, 2)).toBe(KICK_MAX);
    expect(kickTurns(-40, 2)).toBe(-KICK_MAX);
  });

  it('UI-64 kickOrbit animates from where the layer is to there plus the turns, and rests there', () => {
    document.body.innerHTML = '<div class="orbit-kick" style="rotate: 90deg"></div>';
    const el = document.querySelector('.orbit-kick') as HTMLElement;
    const calls: { frames: Keyframe[]; opts: KeyframeAnimationOptions }[] = [];
    el.animate = ((frames: Keyframe[], opts: KeyframeAnimationOptions) => {
      calls.push({ frames, opts });
      return {} as Animation;
    }) as typeof el.animate;
    kickOrbit(el, 0.5, 2200);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.frames).toEqual([{ rotate: '90deg' }, { rotate: '270deg' }]);
    expect(calls[0]?.opts.duration).toBe(2200);
    expect(el.style.rotate).toBe('270deg');
    kickOrbit(el, -0.25, 600);
    expect(calls[1]?.frames).toEqual([{ rotate: '270deg' }, { rotate: '180deg' }]);
  });

  it('UI-64 trailDots: at most 8, behind the ball at even spacing, fading and shrinking, in the trail colours', () => {
    const comet = trailDots(trail('trail.comet'), 22, 0, '#fff');
    expect(comet.length).toBe(8);
    const steps = comet.map((d, i) => d.angle - (i === 0 ? 0 : (comet[i - 1]?.angle ?? 0)));
    for (const st of steps) expect(st).toBeCloseTo(steps[0] ?? 0, 6);
    expect(comet[0]?.angle ?? 0).toBeLessThan(0); // behind a clockwise ball
    for (let i = 1; i < comet.length; i++) {
      expect(comet[i]?.opacity ?? 1).toBeLessThan(comet[i - 1]?.opacity ?? 0);
      expect(comet[i]?.scale ?? 1).toBeLessThan(comet[i - 1]?.scale ?? 0);
    }
    expect(comet.every((d) => d.color === '#ffffff')).toBe(true);
    // Short trails keep their length; colour lists cycle; 'accent' and 'ball' resolve.
    expect(trailDots(trail('trail.ember'), 14, 1, '#fff')).toHaveLength(6);
    const star = trailDots(trail('trail.stardust'), 14, 1, '#fff');
    expect(star.map((d) => d.color).slice(0, 3)).toEqual(['#ffd43b', '#b197fc', '#66d9e8']);
    expect(star[0]?.shape).toBe('star');
    expect(
      trailDots(trail('trail.glow'), 14, 1, '#abc').every((d) => d.color === 'var(--accent)'),
    ).toBe(true);
    expect(
      trailDots(trail('trail.echo'), 14, 1, '#abcdef').every((d) => d.color === '#abcdef'),
    ).toBe(true);
    expect(trailDots(trail('trail.none'), 14, 1, '#fff')).toEqual([]);
    // Spaced by arc length: on a smaller orbit the same spacing is a bigger angle.
    const inner = trailDots(trail('trail.comet'), 22, 2, '#fff');
    expect(Math.abs(inner[0]?.angle ?? 0)).toBeGreaterThan(Math.abs(comet[0]?.angle ?? 0));
  });

  it('UI-64 pinBeat starts only the beat animations at the beat origin', () => {
    document.body.innerHTML = '<main></main>';
    const main = document.querySelector('main') as HTMLElement;
    const anim = (animationName: string) => ({ animationName, startTime: 50 as number | null });
    const ring = anim('beat-ring');
    const core = anim('beat-core');
    const wave = anim('beat-wave');
    const spin = anim('orbit-spin');
    (main as unknown as { getAnimations: () => unknown[] }).getAnimations = () => [
      ring,
      core,
      wave,
      spin,
    ];
    pinBeat(main, 1234.5);
    expect([ring.startTime, core.startTime, wave.startTime]).toEqual([1234.5, 1234.5, 1234.5]);
    expect(spin.startTime).toBe(50);
  });
});
