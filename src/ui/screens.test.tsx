// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeClock, FakeStorage } from '../../tests/support/fakes';
import { SaveStore, defaultSave } from '../meta/save';
import { Tray } from './components/Tray';
import { focusFirst, focusables, navigate, selectFocused } from './focus';
import { resetVisits } from './transition';
import { Game } from './screens/Game';
import { Home } from './screens/Home';
import { LevelMap, mapTrail } from './screens/LevelMap';
import { LevelResults } from './screens/LevelResults';
import { PreRun } from './screens/PreRun';
import { Pause } from './screens/Pause';
import { Results } from './screens/Results';
import { Settings } from './screens/Settings';

afterEach(cleanup);

const noop = () => undefined;
const homeProps = {
  best: 12,
  runs: 7,
  coins: 31,
  reducedMotion: false,
  onEndless: noop,
  onResume: noop,
  onSettings: noop,
  onLevels: noop,
};
const settingsBase = defaultSave('2026-12-06T00:00:00.000Z').settings;

function focusOrder(root: Element): string[] {
  focusFirst(root);
  const names: string[] = [];
  for (let i = 0; i < 20; i++) {
    const el = document.activeElement as HTMLElement | null;
    const name = el?.getAttribute('aria-label') ?? el?.textContent ?? '';
    if (names.includes(name)) break;
    names.push(name.trim());
    navigate(root, 'down');
  }
  return names;
}

describe('UI screens (GDD §10.1)', () => {
  it('UI-01 Home shows "Resume run" iff there is an active run', () => {
    const { unmount } = render(<Home {...homeProps} hasActiveRun={false} />);
    expect(screen.queryByRole('button', { name: /resume run/i })).toBeNull();
    unmount();
    const onResume = vi.fn();
    render(<Home {...homeProps} hasActiveRun onResume={onResume} />);
    fireEvent.click(screen.getByRole('button', { name: /resume run/i }));
    expect(onResume).toHaveBeenCalledOnce();
  });

  it('UI-12 Home: the Core starts Endless, stats show, reduced motion stills it', () => {
    const onEndless = vi.fn();
    const { container, unmount } = render(
      <Home {...homeProps} hasActiveRun={false} onEndless={onEndless} />,
    );
    const core = screen.getByRole('button', { name: 'Endless' });
    expect(core.classList.contains('core-button')).toBe(true);
    fireEvent.click(core);
    expect(onEndless).toHaveBeenCalledOnce();
    const stats = screen.getByTestId('home-stats');
    expect(stats.textContent).toMatch(/12\s*Best turn/i);
    expect(stats.textContent).toMatch(/7\s*Runs/i);
    expect(stats.textContent).toMatch(/31\s*Coins/i);
    expect(container.querySelector('.home.still')).toBeNull();
    unmount();
    const r = render(<Home {...homeProps} hasActiveRun={false} reducedMotion />);
    expect(r.container.querySelector('.home.still')).not.toBeNull();
  });

  it('UI-19 Home and the level map play their intro once and keep their loop phase', () => {
    resetVisits();
    const spy = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    const first = render(<Home {...homeProps} hasActiveRun={false} />);
    const home1 = first.container.querySelector<HTMLElement>('.home');
    expect(home1?.classList.contains('intro')).toBe(true);
    expect(home1?.style.getPropertyValue('--phase')).toMatch(/^-\d+\.\d{3}s$/);
    first.unmount();
    const again = render(<Home {...homeProps} hasActiveRun={false} />);
    const home2 = again.container.querySelector<HTMLElement>('.home');
    expect(home2?.classList.contains('intro')).toBe(false);
    expect(home2?.style.getPropertyValue('--phase')).toMatch(/^-\d+\.\d{3}s$/);
    again.unmount();
    const levels = [{ id: 1, title: 'Level 1', stars: 0 as const, unlocked: true }];
    const m1 = render(<LevelMap levels={levels} onPlay={vi.fn()} onBack={vi.fn()} />);
    const map1 = m1.container.querySelector<HTMLElement>('.level-map');
    expect(map1?.classList.contains('intro')).toBe(true);
    expect(map1?.style.getPropertyValue('--phase')).toMatch(/^-\d+\.\d{3}s$/);
    m1.unmount();
    const m2 = render(<LevelMap levels={levels} onPlay={vi.fn()} onBack={vi.fn()} />);
    expect(m2.container.querySelector('.level-map')?.classList.contains('intro')).toBe(false);
    spy.mockRestore();
  });

  it('UI-16 tapping a floating block knocks its number down and pops it at 0', () => {
    const { container } = render(<Home {...homeProps} hasActiveRun={false} />);
    const floaters = () => Array.from(container.querySelectorAll<HTMLElement>('.floater'));
    expect(floaters()).toHaveLength(6);
    const two = floaters().find((f) => f.textContent === '2');
    expect(two).toBeTruthy();
    const i = floaters().indexOf(two as HTMLElement);
    fireEvent.click(two as HTMLElement);
    expect(floaters()[i]?.textContent).toBe('1');
    expect(floaters()[i]?.classList.contains('hit')).toBe(true);
    fireEvent.click(floaters()[i] as HTMLElement);
    const after = floaters()[i];
    expect(after?.classList.contains('popped')).toBe(true);
    const n = Number(after?.textContent);
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(20);
  });

  it('UI-02 Settings toggles persist to the save', async () => {
    const storage = new FakeStorage();
    const clock = new FakeClock(0);
    const store = new SaveStore(storage, clock, defaultSave('2026-12-06T00:00:00.000Z'));
    const view = () => (
      <Settings
        settings={store.get().settings}
        version="0.0.0"
        onChange={(patch) => {
          store.update((s) => {
            Object.assign(s.settings, patch);
          });
          rerender(view());
        }}
        onBack={noop}
      />
    );
    const { rerender } = render(view());
    const sound = screen.getByRole('switch', { name: /sound/i });
    expect(sound.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sound);
    expect(screen.getByRole('switch', { name: /sound/i }).getAttribute('aria-checked')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('switch', { name: /haptics/i }));
    fireEvent.click(screen.getByRole('button', { name: /aim guide/i }));
    fireEvent.click(screen.getByRole('switch', { name: /reduced motion/i }));
    fireEvent.click(screen.getByRole('switch', { name: /left-handed/i }));
    await store.flush();
    const saved = JSON.parse(storage.data.get('bb.save') ?? 'null') as ReturnType<
      typeof defaultSave
    >;
    expect(saved.settings).toMatchObject({
      sound: true,
      haptics: false,
      aimGuide: 'long',
      reducedMotion: true,
      leftHanded: true,
    });
    expect(screen.getByText(/version 0\.0\.0/i)).toBeTruthy();
  });

  it('UI-11 Settings lists the four themes, checks the current one, and persists a choice', async () => {
    const storage = new FakeStorage();
    const store = new SaveStore(storage, new FakeClock(0), defaultSave('2026-12-06T00:00:00.000Z'));
    const view = () => (
      <Settings
        settings={store.get().settings}
        version="0.0.0"
        onChange={(patch) => {
          store.update((s) => {
            Object.assign(s.settings, patch);
          });
          rerender(view());
        }}
        onBack={noop}
      />
    );
    const { rerender } = render(view());
    const group = screen.getByRole('radiogroup', { name: /theme/i });
    const radios = Array.from(group.querySelectorAll('[role="radio"]'));
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual([
      'Midnight',
      'Sage',
      'Sand',
      'Origami Dusk',
    ]);
    const checked = () =>
      screen
        .getAllByRole('radio')
        .filter((r) => r.getAttribute('aria-checked') === 'true')
        .map((r) => r.getAttribute('aria-label'));
    expect(checked()).toEqual(['Midnight']);
    fireEvent.click(screen.getByRole('radio', { name: 'Origami Dusk' }));
    expect(checked()).toEqual(['Origami Dusk']);
    await store.flush();
    const saved = JSON.parse(storage.data.get('bb.save') ?? 'null') as ReturnType<
      typeof defaultSave
    >;
    expect(saved.settings.theme).toBe('origami');
  });

  it('UI-03 "New best!" only when the score beats the best', () => {
    const { unmount } = render(
      <Results score={10} best={10} newBest={false} onPlayAgain={noop} onHome={noop} />,
    );
    expect(screen.queryByText(/new best/i)).toBeNull();
    expect(screen.getByText('10', { selector: '[data-testid="score"]' })).toBeTruthy();
    unmount();
    render(<Results score={11} best={11} newBest onPlayAgain={noop} onHome={noop} />);
    expect(screen.getByText(/new best/i)).toBeTruthy();
  });

  it('UI-08 every screen is operable with arrows + Enter + Escape (focus order)', () => {
    const cases: [string, () => preact.JSX.Element, string[]][] = [
      [
        'home',
        () => <Home {...homeProps} hasActiveRun={false} />,
        ['Endless', 'Levels', 'Settings'],
      ],
      [
        'home+resume',
        () => <Home {...homeProps} hasActiveRun />,
        ['Endless', 'Resume run', 'Levels', 'Settings'],
      ],
      [
        'pause',
        () => <Pause onResume={noop} onRestart={noop} onSettings={noop} onQuit={noop} />,
        ['Resume', 'Restart', 'Settings', 'Back to menu'],
      ],
      [
        'results',
        () => <Results score={4} best={9} newBest={false} onPlayAgain={noop} onHome={noop} />,
        ['Play again', 'Home'],
      ],
      [
        'settings',
        () => <Settings settings={settingsBase} version="0.0.0" onChange={noop} onBack={noop} />,
        [
          'Sound',
          'Haptics',
          'Aim guide: Short',
          'Reduced motion',
          'Left-handed HUD',
          'Midnight',
          'Sage',
          'Sand',
          'Origami Dusk',
          'Back',
        ],
      ],
    ];
    for (const [name, el, order] of cases) {
      const { container, unmount } = render(el());
      expect(focusOrder(container), name).toEqual(order);
      unmount();
    }
  });

  it('UI-08 Nav wraps, Select activates the focused control, roving tabindex', () => {
    const onQuit = vi.fn();
    const { container } = render(
      <Pause onResume={noop} onRestart={noop} onSettings={noop} onQuit={onQuit} />,
    );
    focusFirst(container);
    navigate(container, 'up'); // wraps to the last
    expect(document.activeElement?.textContent).toBe('Back to menu');
    const tabbable = container.querySelectorAll('[tabindex="0"]');
    expect(tabbable).toHaveLength(1);
    selectFocused(container);
    expect(onQuit).toHaveBeenCalledOnce();
  });

  it('UI-08 Pause Restart asks for confirmation first', () => {
    const onRestart = vi.fn();
    render(<Pause onResume={noop} onRestart={onRestart} onSettings={noop} onQuit={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    expect(onRestart).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /confirm restart/i }));
    expect(onRestart).toHaveBeenCalledOnce();
  });

  it('UI-09 the tray shows the active piece + next 2 with distinct shapes and names', () => {
    render(<Tray queue={['mirror', 'bumper', 'mirror']} active />);
    const active = screen.getByRole('img', { name: 'Active piece: Mirror' });
    expect(active.getAttribute('data-shape')).toBe('mirror');
    expect(screen.getByRole('img', { name: 'Next: Bumper' }).getAttribute('data-shape')).toBe(
      'bumper',
    );
    expect(screen.getByRole('img', { name: 'Then: Mirror' })).toBeTruthy();
    expect(active.querySelector('svg line')).not.toBeNull();
    expect(
      screen.getByRole('img', { name: 'Next: Bumper' }).querySelector('svg circle'),
    ).not.toBeNull();
  });

  it('UI-09 an empty queue shows "No pieces"', () => {
    render(<Tray queue={[]} active={false} />);
    expect(screen.getByText(/no pieces/i)).toBeTruthy();
  });

  const hudBase = {
    turn: 4,
    balls: 5,
    coins: 2,
    resolving: false,
    canRecall: false,
    turbo: false,
    queue: ['bumper', 'portal', 'splitter'] as const,
    placing: false,
    portalExit: false,
    ability: { id: 'powerShot' as const, charge: 40, cap: 100, armed: false },
    danger: false,
    level: null,
  };
  const gameProps = { leftHanded: false, onPause: noop, onTurbo: noop, onRecall: noop };

  it('UI-13 ability button: named with its charge, meter ring, enabled only when full and aiming; coins in the HUD', () => {
    const onAbility = vi.fn();
    const { unmount } = render(<Game {...gameProps} hud={hudBase} onAbility={onAbility} />);
    const btn = screen.getByRole('button', { name: 'Power Shot, 40% charged' });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(btn.querySelector('[data-testid="meter-ring"]')).not.toBeNull();
    expect(screen.getByLabelText('2 coins')).toBeTruthy();
    unmount();
    const full = { ...hudBase, ability: { ...hudBase.ability, charge: 100 } };
    const r2 = render(<Game {...gameProps} hud={full} onAbility={onAbility} />);
    fireEvent.click(screen.getByRole('button', { name: 'Power Shot ready' }));
    expect(onAbility).toHaveBeenCalledOnce();
    r2.unmount();
    const armed = { ...hudBase, ability: { ...hudBase.ability, charge: 0, armed: true } };
    const r3 = render(<Game {...gameProps} hud={armed} onAbility={onAbility} />);
    expect(screen.getByRole('button', { name: 'Power Shot armed' })).toBeTruthy();
    r3.unmount();
    render(<Game {...gameProps} hud={{ ...full, resolving: true }} onAbility={onAbility} />);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Power Shot ready' }).disabled,
    ).toBe(true);
  });

  it('UI-13 placing a portal entry shows the exit hint', () => {
    render(
      <Game
        {...gameProps}
        hud={{ ...hudBase, placing: true, portalExit: true }}
        onAbility={noop}
      />,
    );
    expect(screen.getByRole('status').textContent).toMatch(/exit/i);
  });

  it('DNG-04 danger adds the danger class and a Danger banner', () => {
    const { container, unmount } = render(<Game {...gameProps} hud={hudBase} onAbility={noop} />);
    expect(container.querySelector('.game')?.classList.contains('danger')).toBe(false);
    expect(screen.queryByRole('alert')).toBeNull();
    unmount();
    const r = render(<Game {...gameProps} hud={{ ...hudBase, danger: true }} onAbility={noop} />);
    expect(r.container.querySelector('.game')?.classList.contains('danger')).toBe(true);
    expect(screen.getByRole('alert').textContent).toMatch(/danger/i);
  });

  it('UI-14 the pre-run sheet lists unlocked abilities, preselects the last one, and starts with the choice', () => {
    const onStart = vi.fn();
    const onBack = vi.fn();
    render(
      <PreRun
        abilities={['powerShot', 'shockwave']}
        selected="shockwave"
        onStart={onStart}
        onBack={onBack}
      />,
    );
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual(['Power Shot', 'Shockwave']);
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true']);
    expect(screen.queryByRole('radio', { name: 'Pierce' })).toBeNull();
    fireEvent.click(radios[0] as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledWith('powerShot');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('UI-17 Home has a Levels button; the HUD names the level in a level run', () => {
    const onLevels = vi.fn();
    const r = render(<Home {...homeProps} hasActiveRun={false} onLevels={onLevels} />);
    fireEvent.click(screen.getByRole('button', { name: 'Levels' }));
    expect(onLevels).toHaveBeenCalledOnce();
    r.unmount();
    const g = render(<Game {...gameProps} hud={{ ...hudBase, level: 7 }} onAbility={noop} />);
    expect(screen.getByTestId('turn').textContent).toBe('Level 7 · Turn 4');
    g.unmount();
    render(<Game {...gameProps} hud={hudBase} onAbility={noop} />);
    expect(screen.getByTestId('turn').textContent).toBe('Endless · Turn 4');
  });

  const mapLevels = Array.from({ length: 12 }, (_, i) => ({
    id: i + 1,
    title: `Level ${i + 1}`,
    stars: (i < 3 ? 3 - i : 0) as 0 | 1 | 2 | 3,
    unlocked: i < 5,
  }));

  it('UI-05 level map: locked nodes are not focusable; it scrolls to and focuses the highest unlocked', () => {
    const scrolled: string[] = [];
    const spy = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (
      this: HTMLElement,
    ) {
      scrolled.push(this.getAttribute('aria-label') ?? '');
    });
    const onPlay = vi.fn();
    const onBack = vi.fn();
    const { container } = render(<LevelMap levels={mapLevels} onPlay={onPlay} onBack={onBack} />);
    const node = (n: number) => screen.getByTestId(`level-${n}`);
    expect(node(1).getAttribute('aria-label')).toBe('Level 1, 3 stars');
    expect(node(2).getAttribute('aria-label')).toBe('Level 2, 2 stars');
    expect(node(5).getAttribute('aria-label')).toBe('Level 5, not cleared');
    expect(node(6).getAttribute('aria-label')).toBe('Level 6, locked');
    expect((node(6) as HTMLButtonElement).disabled).toBe(true);
    expect(focusables(container).map((e) => e.dataset['testid'] ?? e.textContent)).toEqual([
      // Top to bottom: the path climbs from level 1 at the bottom.
      'back',
      'level-5',
      'level-4',
      'level-3',
      'level-2',
      'level-1',
    ]);
    expect(scrolled).toEqual(['Level 5, not cleared']);
    expect(document.activeElement).toBe(node(5));
    fireEvent.click(node(6));
    expect(onPlay).not.toHaveBeenCalled();
    fireEvent.click(node(2));
    expect(onPlay).toHaveBeenCalledWith(2);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledOnce();
    spy.mockRestore();
  });

  it('UI-18 level map art: star total, current node callout, tones, perfect nodes, trail, still', () => {
    const spy = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    const levels = mapLevels.map((l) => (l.id === 5 ? { ...l, title: 'Bank shot' } : l));
    const { container, unmount } = render(
      <LevelMap levels={levels} reducedMotion={false} onPlay={vi.fn()} onBack={vi.fn()} />,
    );
    // 3 + 2 + 1 stars of 12 × 3.
    const total = screen.getByTestId('map-stars');
    expect(total.textContent).toContain('6 / 36');
    expect(total.getAttribute('aria-label')).toBe('6 of 36 stars');
    const node = (n: number) => screen.getByTestId(`level-${n}`);
    expect(node(5).getAttribute('aria-current')).toBe('step');
    expect(node(4).getAttribute('aria-current')).toBeNull();
    const callout = screen.getByTestId('map-callout');
    expect(callout.textContent).toContain('Bank shot');
    expect(callout.textContent).toContain('Tap to play');
    expect([1, 2, 3, 4, 5, 6].map((n) => node(n).dataset['tone'])).toEqual([
      '1',
      '2',
      '3',
      '4',
      '1',
      '2',
    ]);
    expect(node(1).classList.contains('perfect')).toBe(true);
    expect(node(2).classList.contains('perfect')).toBe(false);
    const trail = screen.getByTestId('map-trail');
    expect(trail.querySelector('.trail-done')).not.toBeNull();
    expect(trail.querySelector('.trail-ahead')).not.toBeNull();
    expect(container.querySelector('.level-map')?.classList.contains('still')).toBe(false);
    unmount();
    const still = render(
      <LevelMap levels={levels} reducedMotion={true} onPlay={vi.fn()} onBack={vi.fn()} />,
    );
    expect(still.container.querySelector('.level-map')?.classList.contains('still')).toBe(true);
    spy.mockRestore();
  });

  it('UI-18 mapTrail: curves through every node centre, split at the current node', () => {
    // Three nodes, level 1 at the bottom: rows are 84 high, so centres are y = 210, 126, 42.
    const xs = [50, 68, 80];
    const mid = mapTrail(xs, 1);
    expect(mid.done).toBe('M50 210C50 168 68 168 68 126');
    expect(mid.ahead).toBe('M68 126C68 84 80 84 80 42');
    expect(mapTrail(xs, 0).done).toBe('');
    expect(mapTrail(xs, 0).ahead).toBe('M50 210C50 168 68 168 68 126C68 84 80 84 80 42');
    expect(mapTrail(xs, 2).ahead).toBe('');
    expect(mapTrail(xs, 2).done).toBe('M50 210C50 168 68 168 68 126C68 84 80 84 80 42');
  });

  const lr = {
    level: 4,
    title: 'Break through',
    turns: 3,
    coins: 15,
    hasNext: true,
    unlocked: null,
    onNext: noop,
    onRetry: noop,
    onMap: noop,
  };

  it('UI-10 the level loss screen shows the reason ("Crushed" or "Core lost")', () => {
    const r = render(<LevelResults {...lr} won={false} stars={0} reason="crushed" />);
    expect(screen.getByTestId('lose-reason').textContent).toBe('Crushed');
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    expect(focusOrder(r.container)).toEqual(['Retry', 'Map']);
    r.unmount();
    render(<LevelResults {...lr} won={false} stars={0} reason="coreLost" />);
    expect(screen.getByTestId('lose-reason').textContent).toBe('Core lost');
  });

  it('UI-17 the level win screen shows stars, turns, coins, unlocks and Next / Retry / Map', () => {
    const onNext = vi.fn();
    const r = render(
      <LevelResults
        {...lr}
        won
        stars={2}
        reason={null}
        unlocked="Shockwave unlocked!"
        onNext={onNext}
      />,
    );
    expect(screen.getByTestId('stars').getAttribute('aria-label')).toBe('2 stars');
    expect(screen.getByText(/cleared in 3 turns/i)).toBeTruthy();
    expect(screen.getByText('+15 coins')).toBeTruthy();
    expect(screen.getByText('Shockwave unlocked!')).toBeTruthy();
    expect(focusOrder(r.container)).toEqual(['Next', 'Retry', 'Map']);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onNext).toHaveBeenCalledOnce();
    r.unmount();
    render(<LevelResults {...lr} won stars={3} reason={null} hasNext={false} />);
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  });
});
