// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crossfade, firstVisit, phaseVar, resetVisits } from './transition';

function setup() {
  document.documentElement.removeAttribute('data-transitioning');
  document.body.innerHTML =
    '<div class="ui-root"><main class="screen home" data-screen="HOME" data-testid="home" id="h">' +
    '<button data-testid="core">Core</button></main></div><div class="ui-fade"></div>';
  const root = document.querySelector<HTMLElement>('.ui-root');
  const layer = document.querySelector<HTMLElement>('.ui-fade');
  if (!root || !layer) throw new Error('setup');
  return { root, layer };
}

describe('screen transitions (GDD §10.1)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('UI-15 crossfade clones the outgoing UI into an inert layer, then removes it', () => {
    vi.useFakeTimers();
    const { root, layer } = setup();
    crossfade(root, layer, { reducedMotion: false, from: 'HOME', to: 'LEVEL_MAP', phase: '-2s' });
    const clone = layer.firstElementChild as HTMLElement;
    expect(clone).not.toBeNull();
    expect(clone.classList.contains('home')).toBe(true);
    expect(clone.hasAttribute('inert')).toBe(true);
    expect(clone.getAttribute('aria-hidden')).toBe('true');
    expect(layer.querySelector('[data-testid], [data-screen], [id]')).toBeNull();
    expect(clone.style.getPropertyValue('--phase')).toBe('-2s');
    // The live screen is untouched.
    expect(root.querySelector('[data-testid="home"]')).not.toBeNull();
    expect(document.documentElement.dataset['transitioning']).toBe('1');
    vi.advanceTimersByTime(400);
    expect(layer.childElementCount).toBe(0);
    expect(document.documentElement.dataset['transitioning']).toBeUndefined();
  });

  it('UI-15 a second crossfade cancels the first; Reduced motion and GAME → PAUSED make no clone', () => {
    vi.useFakeTimers();
    const { root, layer } = setup();
    crossfade(root, layer, { reducedMotion: false, from: 'HOME', to: 'SETTINGS', phase: '0s' });
    crossfade(root, layer, { reducedMotion: false, from: 'SETTINGS', to: 'HOME', phase: '0s' });
    expect(layer.childElementCount).toBe(1);
    vi.advanceTimersByTime(400);
    expect(layer.childElementCount).toBe(0);

    crossfade(root, layer, { reducedMotion: true, from: 'HOME', to: 'SETTINGS', phase: '0s' });
    expect(layer.childElementCount).toBe(0);
    expect(document.documentElement.dataset['transitioning']).toBeUndefined();
    crossfade(root, layer, { reducedMotion: false, from: 'GAME', to: 'PAUSED', phase: '0s' });
    expect(layer.childElementCount).toBe(0);
    expect(document.documentElement.dataset['transitioning']).toBeUndefined();
  });

  it('UI-19 phaseVar is the negative time since the epoch; firstVisit is true once per screen', () => {
    expect(phaseVar(3500, 2000)).toBe('-1.500s');
    expect(phaseVar(2000, 2000)).toBe('-0.000s');
    resetVisits();
    expect(firstVisit('HOME')).toBe(true);
    expect(firstVisit('HOME')).toBe(false);
    expect(firstVisit('LEVEL_MAP')).toBe(true);
  });
});
