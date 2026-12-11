// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeClock, FakeStorage } from '../../tests/support/fakes';
import { MENU_MUSIC } from '../content/menuMusic';
import { SaveStore, defaultSave } from '../meta/save';
import { Coach } from './components/Coach';
import { Tray } from './components/Tray';
import { GAME_TOUR, HOME_TOUR } from './tour';
import { focusFirst, focusables, navigate, selectFocused } from './focus';
import { resetVisits } from './transition';
import { Game } from './screens/Game';
import { Home } from './screens/Home';
import { LevelMap, mapTrail } from './screens/LevelMap';
import { LevelResults } from './screens/LevelResults';
import { Pause } from './screens/Pause';
import { Results } from './screens/Results';
import { Settings } from './screens/Settings';
import { Shop } from './screens/Shop';
import { PRIVACY_POINTS, PRIVACY_SUMMARY, PRIVACY_URL } from './legal/privacy';
import NOTICES from './legal/notices.json';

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
  onShop: noop,
  difficulty: 'easy' as const,
  onDifficulty: noop,
  nextLevel: 3,
  stars: 7,
  maxStars: 300,
};
const settingsBase = defaultSave('2026-12-06T00:00:00.000Z').settings;
const settingsExtra = {
  coins: 100,
  owned: ['ball.classic', 'trail.none'],
  exportCode: () => 'BB1.code.00000000',
  onImport: () => null,
  onReset: noop,
  onReplayTour: noop,
};
const shopBase = {
  coins: 120,
  owned: ['ball.classic', 'trail.none', 'ball.lime'],
  equipped: { ball: 'ball.classic', trail: 'trail.none' },
  theme: 'midnight' as const,
  reducedMotion: false,
  onBuy: noop,
  onEquip: noop,
  onBack: noop,
};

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

  it('UI-60 Home gives a run to resume its own row (has-run); the Music page lists 11 tracks, Pulse second', () => {
    const a = render(<Home {...homeProps} hasActiveRun />);
    expect(screen.getByTestId('home').classList.contains('has-run')).toBe(true);
    a.unmount();
    render(<Home {...homeProps} hasActiveRun={false} />);
    expect(screen.getByTestId('home').classList.contains('has-run')).toBe(false);
    const css = readFileSync(join(import.meta.dirname, 'styles.css'), 'utf8');
    expect(css).toMatch(/\.home\.has-run \.resume-pill\s*\{[^}]*margin:/);
    expect(MENU_MUSIC.length).toBe(11);
    expect(MENU_MUSIC[1]?.id).toBe('pulse');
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
    expect(stats.textContent).not.toMatch(/Coins/i);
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

  it('UI-27 Home has big Levels and Shop tiles with progress and coins, and a Settings button', () => {
    const onLevels = vi.fn();
    const onShop = vi.fn();
    const onSettings = vi.fn();
    render(
      <Home
        {...homeProps}
        hasActiveRun={false}
        onLevels={onLevels}
        onShop={onShop}
        onSettings={onSettings}
      />,
    );
    const levels = screen.getByRole('button', { name: /^Levels,/ });
    expect(levels.getAttribute('data-tour')).toBe('levels');
    expect(levels.classList.contains('nav-tile')).toBe(true);
    expect(levels.textContent).toMatch(/Level 3/);
    expect(levels.textContent).toMatch(/7\s*\/\s*300/);
    const shop = screen.getByRole('button', { name: /^Shop,/ });
    expect(shop.getAttribute('data-tour')).toBe('shop');
    expect(shop.classList.contains('nav-tile')).toBe(true);
    expect(shop.textContent).toMatch(/31/);
    const settings = screen.getByRole('button', { name: 'Settings' });
    expect(settings.getAttribute('data-tour')).toBe('settings');
    expect(settings.closest('.home-top')).not.toBeNull();
    fireEvent.click(levels);
    fireEvent.click(shop);
    fireEvent.click(settings);
    expect([onLevels, onShop, onSettings].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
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

  it('UI-44 Settings has Sound effects and Music switches, each with a 0–10 volume slider', () => {
    const changes: Record<string, unknown>[] = [];
    const base = defaultSave('2026-12-10T00:00:00.000Z').settings;
    const view = (over: Partial<typeof base>) => (
      <Settings
        settings={{ ...base, ...over }}
        version="0.0.0"
        {...settingsExtra}
        onChange={(patch) => changes.push(patch)}
        onBack={noop}
      />
    );
    const { rerender } = render(view({ sound: true, music: false }));
    expect(screen.getByRole('switch', { name: 'Sound effects' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    const music = screen.getByRole('switch', { name: 'Music' });
    expect(music.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(music);
    expect(changes.at(-1)).toEqual({ music: true });
    const sfxVol = screen.getByRole<HTMLInputElement>('slider', { name: 'Sound effects volume' });
    const musicVol = screen.getByRole<HTMLInputElement>('slider', { name: 'Music volume' });
    expect([sfxVol.min, sfxVol.max, sfxVol.value]).toEqual(['0', '10', '8']);
    expect(musicVol.value).toBe('6');
    expect(sfxVol.disabled).toBe(false);
    expect(musicVol.disabled).toBe(true);
    fireEvent.input(sfxVol, { target: { value: '3' } });
    expect(changes.at(-1)).toEqual({ sfxVolume: 3 });
    rerender(view({ sound: true, music: true }));
    const mv = screen.getByRole<HTMLInputElement>('slider', { name: 'Music volume' });
    expect(mv.disabled).toBe(false);
    fireEvent.input(mv, { target: { value: '10' } });
    expect(changes.at(-1)).toEqual({ musicVolume: 10 });
  });

  it('UI-50 a volume slider whose sound is off looks off: grey track fill and knob, no accent', () => {
    const base = defaultSave('2026-12-10T00:00:00.000Z').settings;
    const { container } = render(
      <Settings
        settings={{ ...base, sound: false, music: true }}
        version="0.0.0"
        {...settingsExtra}
        onChange={noop}
        onBack={noop}
      />,
    );
    const rows = [...container.querySelectorAll('.set-volume')];
    expect(rows.map((r) => r.classList.contains('off'))).toEqual([true, false]);
    const css = readFileSync(join(import.meta.dirname, 'styles.css'), 'utf8');
    // Track fill and knob read one colour, the accent while on and a grey while off.
    expect(css).toMatch(/\.set-volume\s*\{[^}]*--vol-fill:\s*var\(--accent\)/);
    expect(css).toMatch(
      /\.set-volume\.off\s*\{[^}]*--vol-fill:\s*color-mix\([^;]*var\(--on-panel\)/,
    );
    for (const part of [
      '-webkit-slider-runnable-track',
      '-webkit-slider-thumb',
      '-moz-range-progress',
      '-moz-range-thumb',
    ]) {
      const rule =
        new RegExp(`input\\[type='range'\\]::${part}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
      expect(rule, part).toContain('var(--vol-fill)');
      expect(rule, part).not.toContain('var(--accent)');
    }
  });

  it('UI-46 Settings › Music track opens the Music page: Now playing, ten sleeves, pick turns music on', () => {
    const changes: Record<string, unknown>[] = [];
    const base = defaultSave('2026-12-10T00:00:00.000Z').settings;
    const view = (over: Partial<typeof base>) => (
      <Settings
        settings={{ ...base, ...over }}
        version="0.0.0"
        {...settingsExtra}
        onChange={(patch) => changes.push(patch)}
        onBack={noop}
      />
    );
    const { rerender } = render(view({ music: false, menuTrack: 'orbit' }));
    const row = screen.getByRole('button', { name: /^Music track/ });
    expect(row.textContent).toContain('Orbit');
    fireEvent.click(row);
    expect(screen.getByRole('heading', { name: 'Music' })).toBeTruthy();
    const hero = screen.getByRole('region', { name: 'Now playing' });
    expect(hero.textContent).toContain('Music is off');
    fireEvent.click(within(hero).getByRole('button', { name: 'Turn music on' }));
    expect(changes.at(-1)).toEqual({ music: true });
    const group = screen.getByRole('group', { name: 'Tracks' });
    const names = [
      'Orbit',
      'Pulse',
      'Glow Up',
      'Lava Lamp',
      'Bayou Bounce',
      'Corner Store Club',
      'Summer Static',
      'Neon Diary',
      'Sunset Funk',
      'Island Hours',
      'Rooftop Bounce',
    ];
    for (const n of names)
      expect(within(group).getByRole('button', { name: new RegExp(`^${n}`) })).toBeTruthy();
    expect(
      within(group)
        .getByRole('button', { name: /^Orbit/ })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    fireEvent.click(within(group).getByRole('button', { name: /^Lava Lamp/ }));
    expect(changes.at(-1)).toEqual({ menuTrack: 'lavalamp', music: true });
    rerender(view({ music: true, menuTrack: 'lavalamp' }));
    const on = screen.getByRole('region', { name: 'Now playing' });
    expect(on.textContent).toContain('Lava Lamp');
    expect(within(on).queryByRole('button', { name: 'Turn music on' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
  });

  it('UI-02 Settings toggles persist to the save', async () => {
    const storage = new FakeStorage();
    const clock = new FakeClock(0);
    const store = new SaveStore(storage, clock, defaultSave('2026-12-06T00:00:00.000Z'));
    const view = () => (
      <Settings
        settings={store.get().settings}
        version="0.0.0"
        {...settingsExtra}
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

  it('UI-11 Settings lists the owned themes, checks the current one, and persists a choice', async () => {
    const storage = new FakeStorage();
    const store = new SaveStore(storage, new FakeClock(0), defaultSave('2026-12-06T00:00:00.000Z'));
    const view = () => (
      <Settings
        settings={store.get().settings}
        version="0.0.0"
        {...settingsExtra}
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
      Array.from(
        screen.getByRole('radiogroup', { name: /theme/i }).querySelectorAll('[role="radio"]'),
      )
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

  it('UI-28 Settings: switches, a Short/Long aim guide, Replay tour and a header Back', () => {
    const onChange = vi.fn();
    const onReplayTour = vi.fn();
    const onBack = vi.fn();
    const { container } = render(
      <Settings
        settings={settingsBase}
        version="0.0.0"
        {...settingsExtra}
        onReplayTour={onReplayTour}
        onChange={onChange}
        onBack={onBack}
      />,
    );
    for (const name of ['Sound effects', 'Music', 'Haptics', 'Reduced motion', 'Left-handed HUD']) {
      const sw = screen.getByRole('switch', { name });
      expect(sw.getAttribute('aria-checked')).toMatch(/^(true|false)$/);
      expect(sw.querySelector('.switch-knob')).not.toBeNull();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Replay tour' }));
    expect(onReplayTour).toHaveBeenCalledOnce();
    const back = screen.getByRole('button', { name: 'Back' });
    expect(back.closest('.settings-head')).not.toBeNull();
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledOnce();
    expect(container.querySelectorAll('.settings-group').length).toBeGreaterThanOrEqual(4);
    // The whole Aim guide row is one toggle: a tap anywhere on it (here the label) switches it.
    const aim = screen.getByRole('button', { name: 'Aim guide: Short' });
    expect(aim.classList.contains('set-row')).toBe(true);
    expect(aim.querySelector('.segmented .on')?.textContent).toBe('Short');
    const label = aim.querySelector('.set-label');
    if (!label) throw new Error('no label');
    fireEvent.click(label);
    expect(onChange).toHaveBeenLastCalledWith({ aimGuide: 'long' });
    cleanup();
    render(
      <Settings
        settings={{ ...settingsBase, aimGuide: 'long' }}
        version="0.0.0"
        {...settingsExtra}
        onChange={onChange}
        onBack={onBack}
      />,
    );
    const long = screen.getByRole('button', { name: 'Aim guide: Long' });
    expect(long.querySelector('.segmented .on')?.textContent).toBe('Long');
    fireEvent.click(long);
    expect(onChange).toHaveBeenLastCalledWith({ aimGuide: 'short' });
  });

  it('UI-03 "New best!" only when the score beats the best', () => {
    const { unmount } = render(
      <Results score={10} best={10} newBest={false} coins={1} onPlayAgain={noop} onHome={noop} />,
    );
    expect(screen.queryByText(/new best/i)).toBeNull();
    expect(screen.getByText('10', { selector: '[data-testid="score"]' })).toBeTruthy();
    unmount();
    render(<Results score={11} best={11} newBest coins={1} onPlayAgain={noop} onHome={noop} />);
    expect(screen.getByText(/new best/i)).toBeTruthy();
  });

  it('UI-08 every screen is operable with arrows + Enter + Escape (focus order)', () => {
    const cases: [string, () => preact.JSX.Element, string[]][] = [
      [
        'home',
        () => <Home {...homeProps} hasActiveRun={false} />,
        [
          'Endless',
          'Easy',
          'Medium',
          'Hard',
          'Levels, level 3, 7 of 300 stars',
          'Shop, 31 coins',
          'Settings',
        ],
      ],
      [
        'home+resume',
        () => <Home {...homeProps} hasActiveRun />,
        [
          'Endless',
          'Easy',
          'Medium',
          'Hard',
          'Resume run',
          'Levels, level 3, 7 of 300 stars',
          'Shop, 31 coins',
          'Settings',
        ],
      ],
      [
        'pause',
        () => <Pause onResume={noop} onRestart={noop} onSettings={noop} onQuit={noop} />,
        ['Resume', 'Restart', 'Settings', 'Back to menu'],
      ],
      [
        'results',
        () => (
          <Results score={4} best={9} newBest={false} coins={0} onPlayAgain={noop} onHome={noop} />
        ),
        ['Play again', 'Home'],
      ],
      [
        'settings',
        () => (
          <Settings
            settings={settingsBase}
            version="0.0.0"
            {...settingsExtra}
            onChange={noop}
            onBack={noop}
          />
        ),
        [
          'Sound effects',
          'Music',
          'Music track: Orbit',
          'Haptics',
          'Aim guide: Short',
          'Home orbits: Classic',
          'Reduced motion',
          'Left-handed HUD',
          'Text size: Standard',
          'Midnight',
          'Sage',
          'Sand',
          'Origami Dusk',
          'Export save',
          'Import save',
          'Reset progress',
          'Replay tour',
          'Privacy',
          'Credits',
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

  it('UI-26 the tray names the active piece with a drag cue and labels the next ones', () => {
    const { container, rerender } = render(<Tray queue={['mirror', 'bumper', 'booster']} active />);
    const active = screen.getByTestId('tray-active');
    expect(active.getAttribute('aria-label')).toBe('Active piece: Mirror');
    expect(active.textContent).toMatch(/Mirror/);
    const cue = screen.getByTestId('tray-cue');
    expect(cue.textContent).toMatch(/drag/i);
    expect(active.contains(cue)).toBe(true);
    expect(screen.getByText('Next')).toBeTruthy();
    expect(container.querySelector('.tray.dim')).toBeNull();
    rerender(<Tray queue={['mirror', 'bumper', 'booster']} active={false} />);
    expect(screen.queryByTestId('tray-cue')).toBeNull();
    expect(container.querySelector('.tray.dim')).not.toBeNull();
    expect(screen.getByRole('img', { name: 'Active piece: Mirror' })).toBeTruthy();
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
    placed: false,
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
    expect(screen.getByTestId('hud-coins').textContent).toMatch(/2\s*coins/);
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

  it('UI-36 when every unlocked level is cleared the newest one shows its stars, not the Core', () => {
    const spy = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    const levels = Array.from({ length: 3 }, (_, i) => ({
      id: i + 1,
      title: `Level ${i + 1}`,
      stars: 2 as const,
      unlocked: true,
    }));
    const { container } = render(<LevelMap levels={levels} onPlay={vi.fn()} onBack={vi.fn()} />);
    const last = screen.getByTestId('level-3');
    expect(last.getAttribute('aria-current')).toBeNull();
    expect(last.querySelector('.node-stars')).not.toBeNull();
    expect(screen.queryByTestId('map-callout')).toBeNull();
    expect(container.querySelectorAll('.map-node.current')).toHaveLength(0);
    spy.mockRestore();
  });

  it('UI-17 Home has a Levels button; the HUD names the level in a level run', () => {
    const onLevels = vi.fn();
    const r = render(<Home {...homeProps} hasActiveRun={false} onLevels={onLevels} />);
    fireEvent.click(screen.getByRole('button', { name: /^Levels,/ }));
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

/** Every button-like control in `root` has a non-empty accessible name. */
function unnamedControls(root: Element): string[] {
  const bad: string[] = [];
  for (const el of Array.from(
    root.querySelectorAll(
      'button, [role="button"], [role="tab"], [role="radio"], [role="switch"], textarea, input',
    ),
  )) {
    const label =
      el.getAttribute('aria-label') ??
      (el.getAttribute('aria-labelledby')
        ? document.getElementById(el.getAttribute('aria-labelledby') ?? '')?.textContent
        : null) ??
      el.textContent;
    if (!label.trim()) bad.push(el.outerHTML.slice(0, 80));
  }
  return bad;
}

describe('M6 shop and settings (GDD §10.1, §13)', () => {
  it('UI-22 Shop: header, tabs, items with Buy / Equip / Equipped', () => {
    const onBuy = vi.fn();
    const onEquip = vi.fn();
    const onBack = vi.fn();
    const { container } = render(
      <Shop {...shopBase} onBuy={onBuy} onEquip={onEquip} onBack={onBack} />,
    );
    expect(screen.getByTestId('shop-coins').textContent).toMatch(/120/);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Balls', 'Trails', 'Themes', 'Coins']);
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');
    // Balls: Classic + 56 skins + the Supporter ball (UI-62); art skins preview as SVG.
    expect(container.querySelectorAll('.shop-item')).toHaveLength(58);
    expect(container.querySelectorAll('.prev-art svg').length).toBe(37);
    expect(container.querySelector('.prev-art.spin')).not.toBeNull();
    const classic = screen.getByRole('button', { name: 'Classic equipped' });
    expect(classic.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Equip Lime' }));
    expect(onEquip).toHaveBeenCalledWith('ball.lime');
    fireEvent.click(screen.getByRole('button', { name: 'Buy Cherry for 50 coins' }));
    expect(onBuy).toHaveBeenCalledWith('ball.cherry');
    // Trails tab.
    fireEvent.click(screen.getByRole('tab', { name: 'Trails' }));
    expect(screen.getByRole('tab', { name: 'Trails' }).getAttribute('aria-selected')).toBe('true');
    expect(container.querySelectorAll('.shop-item')).toHaveLength(35);
    expect(container.querySelectorAll('.prev-trail svg').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'None equipped' })).toBeTruthy();
    // Themes tab: four built-ins (owned), the Supporter theme and twelve shop themes.
    fireEvent.click(screen.getByRole('tab', { name: 'Themes' }));
    expect(container.querySelectorAll('.shop-item')).toHaveLength(17);
    expect(screen.getByRole('button', { name: 'Midnight equipped' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Equip Sage' }));
    expect(onEquip).toHaveBeenCalledWith('theme.sage');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledOnce();
    expect(container.querySelector('.shop.still')).toBeNull();
  });

  it('UI-22 Shop: Reduced motion stills it; Home has a Shop button', () => {
    const r = render(<Shop {...shopBase} reducedMotion />);
    expect(r.container.querySelector('.shop.still')).not.toBeNull();
    r.unmount();
    const onShop = vi.fn();
    render(<Home {...homeProps} hasActiveRun={false} onShop={onShop} />);
    fireEvent.click(screen.getByRole('button', { name: /^Shop,/ }));
    expect(onShop).toHaveBeenCalledOnce();
  });

  it('UI-04 Buy is disabled with a shortfall label when coins are short', () => {
    const onBuy = vi.fn();
    render(<Shop {...shopBase} coins={20} onBuy={onBuy} />);
    const cherry = screen.getByRole('button', { name: 'Buy Cherry, need 30 more coins' });
    expect((cherry as HTMLButtonElement).disabled).toBe(true);
    expect(cherry.textContent).toMatch(/Need 30 more/);
    fireEvent.click(cherry);
    expect(onBuy).not.toHaveBeenCalled();
  });

  it('UI-11 Settings lists bought shop themes after the built-ins', () => {
    render(
      <Settings
        settings={settingsBase}
        version="0.0.0"
        {...settingsExtra}
        owned={['ball.classic', 'trail.none', 'theme.lilac', 'theme.ember']}
        onChange={noop}
        onBack={noop}
      />,
    );
    const group = screen.getByRole('radiogroup', { name: /theme/i });
    expect(
      Array.from(group.querySelectorAll('[role="radio"]')).map((r) => r.getAttribute('aria-label')),
    ).toEqual(['Midnight', 'Sage', 'Sand', 'Origami Dusk', 'Ember', 'Lilac']);
  });

  it('UI-06 Reset needs two confirmations; Cancel backs out', () => {
    const onReset = vi.fn();
    render(
      <Settings
        settings={settingsBase}
        version="0.0.0"
        {...settingsExtra}
        onReset={onReset}
        onChange={noop}
        onBack={noop}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reset progress' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onReset).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Reset progress' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reset progress' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, reset' }));
    expect(onReset).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onReset).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Reset progress' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, reset' }));
    fireEvent.click(screen.getByRole('button', { name: 'Erase everything' }));
    expect(onReset).toHaveBeenCalledOnce();
  });

  it('UI-06 the reset confirmation names the coins it erases; Import says coins stay', () => {
    render(
      <Settings
        settings={settingsBase}
        version="0.0.0"
        {...settingsExtra}
        coins={1234}
        onChange={noop}
        onBack={noop}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reset progress' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, reset' }));
    const group = screen.getByRole('group', { name: 'Reset progress' });
    expect(group.textContent).toContain(
      "Your 1,234 coins go too, bought coins included. They can't be restored.",
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Import save' }));
    expect(document.body.textContent).toContain('Your coins stay on this device.');
  });

  it('UI-23 Export shows the code; Import reports each error or success', () => {
    const onImport = vi.fn((code: string) =>
      code === 'good' ? null : (code as 'PREFIX' | 'CRC' | 'VERSION' | 'SCHEMA'),
    );
    render(
      <Settings
        settings={settingsBase}
        version="0.0.0"
        {...settingsExtra}
        exportCode={() => 'BB1.abc.12345678'}
        onImport={onImport}
        onChange={noop}
        onBack={noop}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Export save' }));
    const box = screen.getByRole('textbox', { name: 'Save code' });
    expect((box as HTMLTextAreaElement).value).toBe('BB1.abc.12345678');
    expect((box as HTMLTextAreaElement).readOnly).toBe(true);
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Import save' }));
    const messages: Record<string, string> = {
      CRC: "That code is damaged. Check it's complete.",
      PREFIX: "That isn't a Bounceback save code.",
      VERSION: 'That code is from a newer version of the game.',
      SCHEMA: "That code didn't work. Check you copied all of it.",
      good: 'Save imported',
    };
    for (const [code, msg] of Object.entries(messages)) {
      const input = screen.getByRole('textbox', { name: 'Paste a save code' });
      fireEvent.input(input, { target: { value: code } });
      fireEvent.click(screen.getByRole('button', { name: 'Import' }));
      expect(onImport).toHaveBeenLastCalledWith(code);
      expect(screen.getByRole('status').textContent).toBe(msg);
    }
  });

  it('UI-23 Privacy and Credits pages open and return', () => {
    render(
      <Settings
        settings={settingsBase}
        version="0.0.0"
        {...settingsExtra}
        onChange={noop}
        onBack={noop}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Privacy' }));
    expect(screen.getByRole('heading', { name: 'Privacy' })).toBeTruthy();
    expect(screen.getByText(/collects no personal data/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Credits' }));
    expect(screen.getByRole('heading', { name: 'Credits' })).toBeTruthy();
    expect(screen.getByText(/PixiJS/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('switch', { name: /sound/i })).toBeTruthy();
  });

  it('UI-48 Privacy shows the shared policy points and links to the full policy (QA-T4-05)', () => {
    render(
      <Settings
        settings={settingsBase}
        version="0.0.0"
        {...settingsExtra}
        onChange={noop}
        onBack={noop}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Privacy' }));
    expect(screen.getByText(PRIVACY_SUMMARY)).toBeTruthy();
    for (const pt of PRIVACY_POINTS) {
      expect(screen.getByText(pt.title)).toBeTruthy();
      expect(screen.getByText(pt.text)).toBeTruthy();
    }
    // Game Center (M8) is named; the old "no sign-in" line is gone.
    expect(PRIVACY_POINTS.some((pt) => pt.text.includes('Game Center'))).toBe(true);
    expect(screen.queryByText(/no sign-in/i)).toBeNull();
    const link = screen.getByRole('link', { name: 'Full privacy policy' });
    expect(link.getAttribute('href')).toBe(PRIVACY_URL);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('UI-47 Credits › Open-source licences lists every bundled notice with its licence text', () => {
    render(
      <Settings
        settings={settingsBase}
        version="0.0.0"
        {...settingsExtra}
        onChange={noop}
        onBack={noop}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Credits' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open-source licences' }));
    expect(screen.getByRole('heading', { name: 'Licences' })).toBeTruthy();
    const page = screen.getByTestId('settings');
    expect(NOTICES.packages.length).toBeGreaterThan(5);
    for (const n of NOTICES.packages) {
      const row = within(page).getByTestId(`notice-${n.name}`);
      expect(row.textContent).toContain(n.name);
      expect(row.textContent).toContain(n.license);
      for (const c of n.copyright) expect(row.textContent).toContain(c);
    }
    const texts = page.querySelectorAll('pre.licence-text');
    expect(texts).toHaveLength(NOTICES.texts.length);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Credits' })).toBeTruthy();
  });

  it('UI-24 Endless results show the coins earned', () => {
    render(
      <Results score={23} best={30} newBest={false} coins={7} onPlayAgain={noop} onHome={noop} />,
    );
    expect(screen.getByText('+7 coins')).toBeTruthy();
  });

  it('UI-07 every control on every menu screen has an accessible name', () => {
    const screens: [string, () => preact.JSX.Element][] = [
      ['home', () => <Home {...homeProps} hasActiveRun />],
      ['shop', () => <Shop {...shopBase} coins={10} />],
      [
        'settings',
        () => (
          <Settings
            settings={settingsBase}
            version="0.0.0"
            {...settingsExtra}
            onChange={noop}
            onBack={noop}
          />
        ),
      ],
      [
        'results',
        () => (
          <Results score={1} best={2} newBest={false} coins={0} onPlayAgain={noop} onHome={noop} />
        ),
      ],
      ['pause', () => <Pause onResume={noop} onRestart={noop} onSettings={noop} onQuit={noop} />],
      [
        'map',
        () => (
          <LevelMap
            levels={[
              { id: 1, title: 'First', stars: 3, unlocked: true },
              { id: 2, title: 'Second', stars: 0, unlocked: true },
              { id: 3, title: 'Third', stars: 0, unlocked: false },
            ]}
            reducedMotion
            onPlay={noop}
            onBack={noop}
          />
        ),
      ],
    ];
    for (const [name, el] of screens) {
      const { container, unmount } = render(el());
      expect(unnamedControls(container), name).toEqual([]);
      // Shop and Settings: every tab / page too.
      if (name === 'shop')
        for (const tab of ['Trails', 'Themes']) {
          fireEvent.click(screen.getByRole('tab', { name: tab }));
          expect(unnamedControls(container), `${name} ${tab}`).toEqual([]);
        }
      if (name === 'settings')
        for (const page of ['Export save', 'Import save', 'Privacy', 'Credits']) {
          fireEvent.click(screen.getByRole('button', { name: page }));
          expect(unnamedControls(container), `${name} ${page}`).toEqual([]);
          fireEvent.click(screen.getByRole('button', { name: 'Back' }));
        }
      unmount();
    }
  });
});

/** aria-label on an element with no role is ignored by VoiceOver (generic div/span/p). */
function ignoredLabels(root: Element): string[] {
  return Array.from(root.querySelectorAll('[aria-label]'))
    .filter(
      (el) => ['DIV', 'SPAN', 'P', 'LI', 'I', 'B'].includes(el.tagName) && !el.hasAttribute('role'),
    )
    .map((el) => el.outerHTML.slice(0, 80));
}

describe('M7 accessibility pass (NFR-08)', () => {
  const hud = {
    turn: 4,
    balls: 5,
    coins: 2,
    resolving: true,
    canRecall: true,
    turbo: false,
    queue: ['bumper', 'portal', 'splitter'] as const,
    placing: false,
    portalExit: false,
    placed: false,
    ability: { id: 'powerShot' as const, charge: 100, cap: 100, armed: false },
    danger: true,
    level: 7,
  };
  const lrBase = {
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

  it('UI-29 VoiceOver: every control on the Game HUD, level results and tour cards is named; no aria-label sits on a role-less element on any screen; HUD numbers read as words and the turn line is a polite live region', () => {
    const screens: [string, () => preact.JSX.Element][] = [
      [
        'game',
        () => (
          <Game
            hud={hud}
            leftHanded={false}
            onPause={noop}
            onTurbo={noop}
            onRecall={noop}
            onAbility={noop}
          />
        ),
      ],
      ['level won', () => <LevelResults {...lrBase} won stars={2} reason={null} />],
      ['level lost', () => <LevelResults {...lrBase} won={false} stars={0} reason="crushed" />],
      ['home tour', () => <Coach steps={HOME_TOUR} modal lastLabel="Let's play" onDone={noop} />],
      ['game tour', () => <Coach steps={GAME_TOUR} step={0} lastLabel="Got it" onDone={noop} />],
      ['home', () => <Home {...homeProps} hasActiveRun />],
      ['shop', () => <Shop {...shopBase} />],
      [
        'settings',
        () => (
          <Settings
            settings={settingsBase}
            version="0.0.0"
            {...settingsExtra}
            onChange={noop}
            onBack={noop}
          />
        ),
      ],
      [
        'results',
        () => (
          <Results score={1} best={2} newBest={false} coins={0} onPlayAgain={noop} onHome={noop} />
        ),
      ],
      ['pause', () => <Pause onResume={noop} onRestart={noop} onSettings={noop} onQuit={noop} />],
      [
        'map',
        () => (
          <LevelMap
            levels={[
              { id: 1, title: 'First', stars: 3, unlocked: true },
              { id: 2, title: 'Second', stars: 0, unlocked: false },
            ]}
            reducedMotion
            onPlay={noop}
            onBack={noop}
          />
        ),
      ],
    ];
    for (const [name, el] of screens) {
      const { container, unmount } = render(el());
      expect(unnamedControls(container), name).toEqual([]);
      expect(ignoredLabels(container), name).toEqual([]);
      unmount();
    }
    render(
      <Game
        hud={hud}
        leftHanded={false}
        onPause={noop}
        onTurbo={noop}
        onRecall={noop}
        onAbility={noop}
      />,
    );
    const visibleText = (el: Element): string => {
      const c = el.cloneNode(true) as Element;
      for (const h of Array.from(c.querySelectorAll('[aria-hidden="true"]'))) h.remove();
      return c.textContent.replace(/\s+/g, ' ').trim();
    };
    expect(visibleText(screen.getByTestId('hud-coins'))).toBe('+2 coins this run');
    expect(visibleText(screen.getByTestId('hud-balls'))).toBe('5 balls');
    expect(screen.getByTestId('turn').getAttribute('aria-live')).toBe('polite');
  });

  it('UI-30 D-pad focus order on the remaining menus: Shop, level loss', () => {
    const shop = render(<Shop {...shopBase} />);
    const order = focusOrder(shop.container);
    expect(order[0]).toBe('Back');
    expect(order.slice(1, 4)).toEqual(['Balls', 'Trails', 'Themes']);
    expect(order.length).toBeGreaterThan(4);
    shop.unmount();
    const lost = render(<LevelResults {...lrBase} won={false} stars={0} reason="crushed" />);
    expect(focusOrder(lost.container)).toEqual(['Retry', 'Map']);
    lost.unmount();
  });
});

describe('playtest fixes before M8 (GDD §8, §9.1, §10.1)', () => {
  const hud = {
    turn: 4,
    balls: 5,
    coins: 2,
    resolving: false,
    canRecall: false,
    turbo: false,
    queue: ['bumper', 'portal', 'splitter'] as const,
    placing: false,
    portalExit: false,
    placed: false,
    ability: { id: 'powerShot' as const, charge: 40, cap: 100, armed: false },
    danger: false,
    level: null,
    abilityPrice: 15,
    wallet: 20,
  };
  const props = {
    leftHanded: false,
    onPause: noop,
    onTurbo: noop,
    onRecall: noop,
    onAbility: noop,
    onBuyAbility: noop,
    onFire: noop,
  };

  it('UI-31 while aiming the bottom bar has a fine-aim drag bar and a Fire button; both hide while balls fly', () => {
    const onFire = vi.fn();
    const { unmount } = render(<Game {...props} hud={hud} onFire={onFire} />);
    expect(screen.getByTestId('aim-bar').textContent).toMatch(/fine aim/i);
    fireEvent.click(screen.getByRole('button', { name: 'Fire' }));
    expect(onFire).toHaveBeenCalledOnce();
    unmount();
    render(<Game {...props} hud={{ ...hud, resolving: true }} />);
    expect(screen.queryByTestId('aim-bar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Fire' })).toBeNull();
  });

  it('UI-32 an uncharged ability can be bought with coins; short of coins it is disabled; none when charged or armed', () => {
    const onBuy = vi.fn();
    const { unmount } = render(<Game {...props} hud={hud} onBuyAbility={onBuy} />);
    const buy = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Buy Power Shot for 15 coins',
    });
    expect(buy.textContent).toContain('15');
    fireEvent.click(buy);
    expect(onBuy).toHaveBeenCalledOnce();
    unmount();
    const short = render(<Game {...props} hud={{ ...hud, wallet: 9 }} />);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Buy Power Shot for 15 coins' })
        .disabled,
    ).toBe(true);
    short.unmount();
    const full = { ...hud, ability: { ...hud.ability, charge: 100 } };
    const f = render(<Game {...props} hud={full} />);
    expect(screen.queryByRole('button', { name: /^Buy / })).toBeNull();
    f.unmount();
    render(<Game {...props} hud={{ ...hud, abilityPrice: null }} />);
    expect(screen.queryByRole('button', { name: /^Buy / })).toBeNull();
  });

  it('UI-33 Endless results offer Continue for coins (or say how many more), and a rewarded ad when one is available', () => {
    const onContinue = vi.fn();
    const onWatchAd = vi.fn();
    const base = {
      score: 23,
      best: 30,
      newBest: false,
      coins: 7,
      onPlayAgain: noop,
      onHome: noop,
      onContinue,
      onWatchAd,
    };
    const { unmount } = render(
      <Results {...base} wallet={60} continuePrice={50} adAvailable={false} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continue for 50 coins' }));
    expect(onContinue).toHaveBeenCalledOnce();
    expect(screen.getByText(/clears the bottom rows/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /watch an ad/i })).toBeNull();
    unmount();
    const r2 = render(<Results {...base} wallet={20} continuePrice={50} adAvailable />);
    const cont = screen.getByRole<HTMLButtonElement>('button', { name: 'Continue for 50 coins' });
    expect(cont.disabled).toBe(true);
    expect(cont.textContent).toContain('Need 30 more');
    fireEvent.click(screen.getByRole('button', { name: 'Watch an ad for 25 coins' }));
    expect(onWatchAd).toHaveBeenCalledOnce();
    r2.unmount();
    render(<Results {...base} wallet={500} continuePrice={null} adAvailable={false} />);
    expect(screen.queryByRole('button', { name: /^Continue/ })).toBeNull();
  });

  it('UI-34 Home picks the Endless difficulty (Easy / Medium / Hard) and shows that difficulty’s best', () => {
    const onDifficulty = vi.fn();
    render(
      <Home {...homeProps} hasActiveRun={false} difficulty="medium" onDifficulty={onDifficulty} />,
    );
    const group = screen.getByRole('radiogroup', { name: 'Difficulty' });
    const radios = group.querySelectorAll('[role="radio"]');
    expect([...radios].map((r) => r.textContent)).toEqual(['Easy', 'Medium', 'Hard']);
    expect(screen.getByRole('radio', { name: 'Medium' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Hard' }));
    expect(onDifficulty).toHaveBeenCalledWith('hard');
    expect(screen.getByTestId('home-stats').textContent).toMatch(/12\s*Best turn · Medium/);
  });

  it('UI-37 the HUD shows coins with the coin icon, never a "$"', () => {
    render(<Game {...props} hud={hud} />);
    const coins = screen.getByTestId('hud-coins');
    expect(coins.querySelector('.coin-dot')).not.toBeNull();
    expect(coins.textContent).not.toContain('$');
    expect(coins.textContent).toMatch(/2\s*coins/);
  });

  it('UI-38 Run over: hero score, New best ribbon, best and coin chips, a Keep going card with the wallet, one action row', () => {
    const base = { score: 34, best: 41, coins: 27, onPlayAgain: noop, onHome: noop };
    const { container, unmount } = render(
      <Results {...base} newBest={false} wallet={180} continuePrice={50} />,
    );
    const hero = container.querySelector('.ro-hero');
    expect(hero?.querySelector('[data-testid="score"]')?.textContent).toBe('34');
    expect(screen.queryByText(/new best/i)).toBeNull();
    const chips = [...container.querySelectorAll('.ro-chip')].map((c) => c.textContent);
    expect(chips).toEqual([
      expect.stringMatching(/Best\s*41/),
      expect.stringMatching(/\+27\s*coins/),
    ]);
    const card = screen.getByTestId('continue-offer');
    expect(card.textContent).toMatch(/Keep going\?/);
    expect(screen.getByTestId('wallet').textContent).toMatch(/You have\s*180/);
    const row = container.querySelector('.ro-actions');
    expect([...(row?.querySelectorAll('button') ?? [])].map((b) => b.textContent)).toEqual([
      'Play again',
      'Home',
    ]);
    expect(screen.getByRole('button', { name: 'Play again' }).classList.contains('primary')).toBe(
      false,
    );
    unmount();
    render(<Results {...base} newBest continuePrice={null} />);
    expect(screen.getByText(/new best/i)).toBeTruthy();
    expect(screen.queryByTestId('continue-offer')).toBeNull();
    expect(screen.getByRole('button', { name: 'Play again' }).classList.contains('primary')).toBe(
      true,
    );
  });

  it('UI-49 Run over puts focus on Play again, not the paid Continue; Continue is one step up', () => {
    const onContinue = vi.fn();
    const { container } = render(
      <Results
        score={12}
        best={30}
        newBest={false}
        coins={4}
        wallet={200}
        continuePrice={50}
        adAvailable
        onContinue={onContinue}
        onWatchAd={noop}
        onPlayAgain={noop}
        onHome={noop}
      />,
    );
    focusFirst(container);
    expect(document.activeElement?.textContent).toBe('Play again');
    selectFocused(container);
    expect(onContinue).not.toHaveBeenCalled();
    navigate(container, 'up'); // past the ad button
    navigate(container, 'up');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Continue for 50 coins');
    // Screens without a preferred control still focus their first one.
    cleanup();
    const pause = render(
      <Pause onResume={noop} onRestart={noop} onSettings={noop} onQuit={noop} />,
    );
    focusFirst(pause.container);
    expect(document.activeElement?.textContent).toBe('Resume');
  });

  it('UI-39 Home stats: two chips, best turn and runs for the difficulty, number beside label, no coins', () => {
    render(<Home {...homeProps} hasActiveRun={false} difficulty="hard" />);
    const chips = screen.getByTestId('home-stats').querySelectorAll('.stat-chip');
    expect([...chips].map((c) => c.textContent)).toEqual([
      expect.stringMatching(/^12\s*Best turn · Hard$/),
      expect.stringMatching(/^7\s*Runs · Hard$/),
    ]);
  });

  it('UI-40 the difficulty switch is a segmented track with a thumb and pips; the aim bar reads the angle', () => {
    const { container, unmount } = render(
      <Home {...homeProps} hasActiveRun={false} difficulty="medium" />,
    );
    const group = screen.getByRole('radiogroup', { name: 'Difficulty' });
    expect(group.hasAttribute('data-segmented')).toBe(true);
    expect(group.style.getPropertyValue('--seg-i')).toBe('1');
    expect(group.querySelector('.seg-thumb')).not.toBeNull();
    const pips = [...group.querySelectorAll('[role="radio"]')].map(
      (r) => r.querySelectorAll('.pip.on').length,
    );
    expect(pips).toEqual([1, 2, 3]);
    expect(container.querySelector('.difficulty.d-medium')).not.toBeNull();
    unmount();
    const g = render(<Game {...props} hud={{ ...hud, aimDeg: 72.4321 }} />);
    expect(screen.getByTestId('aim-bar').textContent).toContain('72.4°');
    g.unmount();
    render(<Game {...props} hud={{ ...hud, aimDeg: null }} />);
    expect(screen.getByTestId('aim-bar').textContent).toContain('–');
  });

  it('UI-42 the ability explains itself: swap tag on turn 1, ready and armed callouts, none while charging or flying', () => {
    const onSwap = vi.fn();
    const callout = () => document.querySelector('[data-testid="ability-callout"]');
    const r1 = render(
      <Game {...props} hud={{ ...hud, canSwapAbility: true }} onSwapAbility={onSwap} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Swap ability, now Power Shot' }));
    expect(onSwap).toHaveBeenCalledOnce();
    expect(callout()?.textContent).toMatch(/Power Shot.*tap to swap/);
    r1.unmount();
    const r2 = render(<Game {...props} hud={hud} />);
    expect(callout()).toBeNull(); // charging
    r2.unmount();
    const ready = { ...hud, ability: { ...hud.ability, charge: 100 } };
    const r3 = render(<Game {...props} hud={ready} />);
    expect(callout()?.textContent).toMatch(/Power Shot ready · tap: ×3 damage next shot/);
    r3.unmount();
    const armed = { ...hud, ability: { ...hud.ability, id: 'shockwave' as const, armed: true } };
    const r4 = render(<Game {...props} hud={armed} />);
    expect(callout()?.textContent).toMatch(/Shockwave on · clears the 2 lowest rows/);
    r4.unmount();
    render(<Game {...props} hud={{ ...ready, resolving: true }} />);
    expect(callout()).toBeNull();
  });

  it('UI-43 Pause is a card: run line, Resume first, Restart and Settings as tiles, Back to menu last', () => {
    const { container } = render(
      <Pause
        subtitle="Endless · Turn 34"
        onResume={noop}
        onRestart={noop}
        onSettings={noop}
        onQuit={noop}
      />,
    );
    expect(container.querySelector('.pause-card .ro-kicker')?.textContent).toBe('Paused');
    expect(container.querySelector('.pause-sub')?.textContent).toBe('Endless · Turn 34');
    const names = [...container.querySelectorAll('button')].map((b) => b.textContent);
    expect(names).toEqual(['Resume', 'Restart', 'Settings', 'Back to menu']);
    expect(screen.getByRole('button', { name: 'Resume' }).classList.contains('primary')).toBe(true);
    const tiles = container.querySelectorAll('.pause-tiles button');
    expect([...tiles].map((b) => b.textContent)).toEqual(['Restart', 'Settings']);
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    expect(screen.getByText("This run's progress is lost.")).toBeTruthy();
    const row = container.querySelectorAll('.pause-confirm-row button');
    expect([...row].map((b) => b.textContent)).toEqual(['Restart', 'Cancel']);
  });
});
