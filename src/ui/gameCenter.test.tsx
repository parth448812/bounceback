// @vitest-environment happy-dom
// GC-05: Game Center on Home and in Settings (GDD §10.1 Home and Settings rows, §13 RULE-META-12/14).
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultSave } from '../meta/save';
import { Home } from './screens/Home';
import { Settings } from './screens/Settings';

afterEach(cleanup);

const noop = () => undefined;
const homeProps = {
  hasActiveRun: false,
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
const settingsProps = {
  settings: defaultSave('2026-12-06T00:00:00.000Z').settings,
  version: '1.0.0',
  coins: 100,
  owned: ['ball.classic', 'trail.none'],
  exportCode: () => 'BB1.code.00000000',
  onImport: () => null,
  onReset: noop,
  onReplayTour: noop,
  onChange: noop,
  onBack: noop,
};
const signedIn = { available: true, alias: 'Tester' };
const signedOut = { available: true, alias: null };
const unavailable = { available: false, alias: null };

describe('GC-05 Game Center UI', () => {
  it('GC-05 Home: the trophy button shows left of Settings only while signed in and opens the leaderboards', () => {
    const show = vi.fn();
    const { container, rerender } = render(
      <Home {...homeProps} gameCenter={signedIn} onGameCenter={show} />,
    );
    const btn = screen.getByRole('button', { name: 'Game Center leaderboards' });
    const top = container.querySelector('.home-top');
    expect(top?.contains(btn)).toBe(true);
    // Left of the gear: it comes first in the top bar.
    const buttons = [...(top?.querySelectorAll('button') ?? [])];
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Game Center leaderboards',
      'Settings',
    ]);
    fireEvent.click(btn);
    expect(show).toHaveBeenCalledWith('leaderboards');
    rerender(<Home {...homeProps} gameCenter={signedOut} onGameCenter={show} />);
    expect(screen.queryByRole('button', { name: 'Game Center leaderboards' })).toBeNull();
    rerender(<Home {...homeProps} gameCenter={unavailable} onGameCenter={show} />);
    expect(screen.queryByRole('button', { name: 'Game Center leaderboards' })).toBeNull();
    rerender(<Home {...homeProps} />);
    expect(screen.queryByRole('button', { name: 'Game Center leaderboards' })).toBeNull();
  });

  it('GC-05 Settings: signed in shows "Signed in as nickname" (opens the leaderboards) and Achievements', () => {
    const show = vi.fn();
    render(<Settings {...settingsProps} gameCenter={signedIn} onGameCenter={show} />);
    expect(screen.getByRole('region', { name: 'Game Center' })).toBeTruthy();
    const row = screen.getByRole('button', { name: 'Signed in as Tester, Leaderboards' });
    expect(row.textContent).toContain('Signed in as Tester');
    fireEvent.click(row);
    expect(show).toHaveBeenLastCalledWith('leaderboards');
    fireEvent.click(screen.getByRole('button', { name: 'Achievements' }));
    expect(show).toHaveBeenLastCalledWith('achievements');
  });

  it('GC-05 Settings: signed out reads "Not signed in, use the Settings app"; unavailable hides the group', () => {
    const show = vi.fn();
    const { rerender } = render(
      <Settings {...settingsProps} gameCenter={signedOut} onGameCenter={show} />,
    );
    const group = screen.getByRole('region', { name: 'Game Center' });
    expect(group.textContent).toContain('Not signed in, use the Settings app');
    expect(screen.queryByRole('button', { name: /Signed in as/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Achievements' })).toBeNull();
    rerender(<Settings {...settingsProps} gameCenter={unavailable} onGameCenter={show} />);
    expect(screen.queryByRole('region', { name: 'Game Center' })).toBeNull();
    rerender(<Settings {...settingsProps} />);
    expect(screen.queryByRole('region', { name: 'Game Center' })).toBeNull();
    expect(show).not.toHaveBeenCalled();
  });

  it('GC-05 Reset progress: the second confirmation says Game Center scores and achievements stay (only with Game Center)', () => {
    const { rerender } = render(<Settings {...settingsProps} gameCenter={signedOut} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reset progress' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, reset' }));
    const confirm = screen.getByRole('group', { name: 'Reset progress' });
    expect(confirm.textContent).toContain('Game Center scores and achievements stay.');
    rerender(<Settings {...settingsProps} gameCenter={unavailable} />);
    expect(screen.getByRole('group', { name: 'Reset progress' }).textContent).not.toContain(
      'Game Center',
    );
  });
});
