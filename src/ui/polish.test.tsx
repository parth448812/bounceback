// @vitest-environment happy-dom
// QA batch 11 (docs/10-QA-REPORT.md): accessibility, layout and polish of the DOM screens.
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultSave } from '../meta/save';
import { focusFirst, focusables, navigate } from './focus';
import { Game } from './screens/Game';
import { Home } from './screens/Home';
import { LevelResults } from './screens/LevelResults';
import { Results } from './screens/Results';
import { IMPORT_MESSAGES, Settings } from './screens/Settings';
import { GAME_TOUR } from './tour';
import { textScale, TEXT_SCALE } from './textSize';

afterEach(cleanup);

const noop = () => undefined;
const settingsBase = defaultSave('2026-12-10T00:00:00.000Z').settings;
const settingsExtra = {
  version: '0.0.0',
  coins: 100,
  owned: ['ball.classic', 'trail.none'],
  exportCode: () => 'BB1.code.00000000',
  onImport: () => null,
  onReset: noop,
  onReplayTour: noop,
  onBack: noop,
};
const homeProps = {
  best: 12,
  runs: 7,
  coins: 100,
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
  maxStars: 1500,
  hasActiveRun: false,
};
const hud = {
  turn: 1,
  balls: 1,
  coins: 1,
  resolving: false,
  canRecall: false,
  turbo: false,
  queue: ['bumper', 'mirror', 'portal'] as const,
  placing: false,
  portalExit: false,
  placed: false,
  ability: { id: 'powerShot' as const, charge: 0, cap: 100, armed: false },
  danger: false,
  level: null,
  abilityPrice: 15,
  wallet: 100,
  aimDeg: 80,
};
const gameProps = {
  leftHanded: false,
  onPause: noop,
  onTurbo: noop,
  onRecall: noop,
  onAbility: noop,
  onFire: noop,
};
const visibleText = (el: Element): string => {
  const c = el.cloneNode(true) as Element;
  for (const h of Array.from(c.querySelectorAll('[aria-hidden="true"], .sr-only'))) h.remove();
  return c.textContent.replace(/\s+/g, ' ').trim();
};

describe('QA batch 11: accessibility (QA-T6-06..10)', () => {
  it('UI-51 the fine-aim bar is a VoiceOver slider: a native range in 0.1° steps that reads the angle', () => {
    render(<Game {...gameProps} hud={hud} />);
    const slider = screen.getByRole<HTMLInputElement>('slider', { name: 'Aim' });
    expect(slider.type).toBe('range');
    expect(slider.step).toBe('0.1');
    expect(slider.min).toBe('8');
    expect(slider.max).toBe('172');
    expect(slider.value).toBe('80');
    expect(slider.getAttribute('aria-valuetext')).toBe('80.0 degrees, 10.0 right of straight up');
    // The input device reads the change against the angle it was drawn with.
    expect(slider.dataset['aim']).toBe('80');
    expect(slider.hasAttribute('data-aim-slider')).toBe(true);
    cleanup();
    render(<Game {...gameProps} hud={{ ...hud, aimDeg: 90 }} />);
    expect(screen.getByRole('slider', { name: 'Aim' }).getAttribute('aria-valuetext')).toBe(
      '90.0 degrees, straight up',
    );
    cleanup();
    render(<Game {...gameProps} hud={{ ...hud, aimDeg: 101.25 }} />);
    expect(screen.getByRole('slider', { name: 'Aim' }).getAttribute('aria-valuetext')).toBe(
      '101.3 degrees, 11.3 left of straight up',
    );
    cleanup();
    // No slider while balls fly.
    render(<Game {...gameProps} hud={{ ...hud, resolving: true }} />);
    expect(screen.queryByRole('slider')).toBeNull();
  });

  it('UI-52 D-pad and arrow keys reach sliders and text fields; left/right step a focused slider, up/down move on', () => {
    const onChange = vi.fn();
    const s = { ...settingsBase, sound: true, sfxVolume: 5 };
    const { container } = render(<Settings settings={s} {...settingsExtra} onChange={onChange} />);
    const items = focusables(container);
    const vol = screen.getByRole<HTMLInputElement>('slider', { name: 'Sound effects volume' });
    expect(items).toContain(vol);
    // Music is off: its slider is disabled and skipped.
    expect(items).not.toContain(screen.getByRole('slider', { name: 'Music volume' }));
    focusFirst(container);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Sound effects');
    navigate(container, 'down');
    expect(document.activeElement).toBe(vol);
    navigate(container, 'right');
    expect(document.activeElement).toBe(vol);
    expect(onChange).toHaveBeenLastCalledWith({ sfxVolume: 6 });
    navigate(container, 'left');
    expect(onChange).toHaveBeenLastCalledWith({ sfxVolume: 5 });
    navigate(container, 'down');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Music');
    cleanup();
    // The Import page's text field is reachable too.
    const imp = render(<Settings settings={settingsBase} {...settingsExtra} onChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Import save' }));
    expect(focusables(imp.container)).toContain(
      screen.getByRole('textbox', { name: 'Paste a save code' }),
    );
  });

  it('UI-53 Settings › Text size cycles Standard, Large, Larger and is announced', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <Settings settings={settingsBase} {...settingsExtra} onChange={onChange} />,
    );
    const row = screen.getByRole('button', { name: 'Text size: Standard' });
    fireEvent.click(row);
    expect(onChange).toHaveBeenLastCalledWith({ textSize: 'large' });
    rerender(
      <Settings
        settings={{ ...settingsBase, textSize: 'large' }}
        {...settingsExtra}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Text size: Large' }));
    expect(onChange).toHaveBeenLastCalledWith({ textSize: 'larger' });
    rerender(
      <Settings
        settings={{ ...settingsBase, textSize: 'larger' }}
        {...settingsExtra}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Text size: Larger' }));
    expect(onChange).toHaveBeenLastCalledWith({ textSize: 'standard' });
  });

  it('UI-53 textScale: the setting, or the iPhone Text Size if bigger, capped at 1.3', () => {
    expect(TEXT_SCALE).toEqual({ standard: 1, large: 1.15, larger: 1.3 });
    expect(textScale('standard', null)).toBe(1);
    expect(textScale('large', null)).toBe(1.15);
    expect(textScale('larger', null)).toBe(1.3);
    // iOS body text is 17 pt at the default Text Size.
    expect(textScale('standard', 17)).toBe(1);
    expect(textScale('standard', 14)).toBe(1);
    expect(textScale('standard', 19)).toBe(1.12);
    expect(textScale('large', 19)).toBe(1.15);
    expect(textScale('standard', 40)).toBe(1.3);
    expect(textScale('standard', Number.NaN)).toBe(1);
  });

  it('UI-53 pinch zoom stays off for the board; menus zoom by ui scale × text scale', () => {
    const css = readFileSync(join(__dirname, 'styles.css'), 'utf8');
    expect(css).toMatch(/--menu-scale:\s*calc\(var\(--ui-scale, 1\) \* var\(--text-scale, 1\)\)/);
    expect(css).toMatch(/\.screen,\s*\.overlay\s*\{\s*zoom: var\(--menu-scale\)/);
  });

  it('UI-54 accessible names carry what the tiles and HUD show; the tray is a named region', () => {
    render(<Home {...homeProps} />);
    expect(screen.getByRole('button', { name: 'Levels, level 3, 7 of 1500 stars' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Shop, 100 coins' })).toBeTruthy();
    cleanup();
    const { container } = render(<Game {...gameProps} hud={{ ...hud, coins: 3, balls: 4 }} />);
    expect(screen.getByTestId('hud-coins').textContent.replace(/\s+/g, ' ').trim()).toBe(
      '+3 coins this run',
    );
    expect(visibleText(screen.getByTestId('hud-coins'))).toBe('+3');
    expect(screen.getByRole('region', { name: 'Pieces' })).toBe(
      container.querySelector('[data-testid="tray-area"]'),
    );
  });

  it('UI-55 one coin and one ball read in the singular', () => {
    render(<Game {...gameProps} hud={{ ...hud, coins: 1, balls: 1 }} />);
    expect(screen.getByTestId('hud-coins').textContent.replace(/\s+/g, ' ').trim()).toBe(
      '+1 coin this run',
    );
    expect(visibleText(screen.getByTestId('hud-balls'))).toBe('1');
    expect(screen.getByTestId('hud-balls').textContent.replace(/\s+/g, ' ').trim()).toMatch(
      /^● 1 ball$/,
    );
    cleanup();
    render(
      <Results score={3} best={9} newBest={false} coins={1} onPlayAgain={noop} onHome={noop} />,
    );
    expect(screen.getByText('+1 coin')).toBeTruthy();
    cleanup();
    render(
      <LevelResults
        level={2}
        title="Two"
        won
        stars={3}
        turns={2}
        coins={1}
        reason={null}
        hasNext
        unlocked={null}
        onNext={noop}
        onRetry={noop}
        onMap={noop}
      />,
    );
    expect(screen.getByText('+1 coin')).toBeTruthy();
    cleanup();
    render(<Home {...homeProps} coins={1} />);
    expect(screen.getByRole('button', { name: 'Shop, 1 coin' })).toBeTruthy();
  });
});

describe('QA batch 11: pages and copy (QA-T6-12, QA-T6-16)', () => {
  it('UI-56 Export, Import, Privacy, Credits and Licences use the Settings header (chevron Back, DOM-last) and cards', () => {
    const pages: [string, string, string][] = [
      ['Export save', 'Export save', 'Save code'],
      ['Import save', 'Import save', 'Paste a save code'],
      ['Privacy', 'Privacy', 'Full privacy policy'],
      ['Credits', 'Credits', 'Creator card, Parth Patel. Flip for credits'],
    ];
    for (const [link, title, first] of pages) {
      const { container } = render(
        <Settings settings={settingsBase} {...settingsExtra} onChange={noop} />,
      );
      fireEvent.click(screen.getByRole('button', { name: link }));
      const page = container.querySelector('[data-screen="SETTINGS"]');
      expect(page?.classList.contains('sub-page'), title).toBe(true);
      const head = page?.querySelector('header.settings-head');
      expect(head?.querySelector('h2')?.textContent, title).toBe(title);
      expect(head?.querySelector('button.icon')?.getAttribute('aria-label')).toBe('Back');
      // No plain text Back button at the bottom any more.
      expect(page?.querySelector('nav.menu'), title).toBeNull();
      expect(page?.querySelector('.group-card'), title).not.toBeNull();
      // Header last in the DOM: D-pad focus starts on the page's content.
      expect(page?.lastElementChild).toBe(head);
      const order = focusables(page as Element).map(
        (el) => el.getAttribute('aria-label') ?? el.textContent.trim(),
      );
      expect(order[0], title).toBe(first);
      expect(order[order.length - 1], title).toBe('Back');
      fireEvent.click(head?.querySelector('button.icon') as Element);
      expect(screen.getByRole('button', { name: 'Export save' })).toBeTruthy();
      cleanup();
    }
  });

  it('UI-57 copy: import refusal gives a next step, the Shop tile says what it sells on one line, the ability tip mentions buying', () => {
    expect(IMPORT_MESSAGES.SCHEMA).toBe("That code didn't work. Check you copied all of it.");
    render(<Home {...homeProps} />);
    expect(screen.getByText('New looks')).toBeTruthy();
    const tip = GAME_TOUR.find((s) => /ability/i.test(s.text));
    expect(tip?.text).toBe(
      'Hits charge your ability. Tap it when the ring is full, or buy a charge with coins.',
    );
  });
});
