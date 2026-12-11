// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { BALLS, CLASSIC_BALL, NO_TRAIL, TRAILS } from '../../content/cosmetics';
import { LEVEL_COUNT } from '../../content/levels';
import { MENU_MUSIC } from '../../content/menuMusic';
import { THEME_IDS } from '../../content/themes';
import { defaultSave } from '../../meta/save';
import { focusables } from '../focus';
import { Settings } from '../screens/Settings';
import { COUNT_UP_MS, CREATOR_ROLES, CreatorCard, countUp, creatorStats } from './CreatorCard';

afterEach(cleanup);

const CARD = 'Creator card, Parth Patel. Flip for credits';

describe('Credits creator card (GDD §10.1)', () => {
  it('UI-58 the stats come from the catalogs, and the card shows both faces', () => {
    const stats = creatorStats();
    expect(stats.map((s) => [s.label, s.total])).toEqual([
      ['Levels', LEVEL_COUNT],
      ['Balls', BALLS.filter((b) => b !== CLASSIC_BALL).length],
      ['Trails', TRAILS.filter((t) => t !== NO_TRAIL).length],
      ['Themes', THEME_IDS.length],
      ['Songs', MENU_MUSIC.length],
      ['Developer', 1],
    ]);
    render(<CreatorCard reducedMotion={false} />);
    const card = screen.getByRole('button', { name: CARD });
    expect(card.hasAttribute('data-tilt')).toBe(true);
    expect(within(card).getByText('Legendary')).toBeTruthy();
    expect(within(card).getByText('1 / 1')).toBeTruthy();
    expect(within(card).getByText('PARTH PATEL')).toBeTruthy();
    for (const s of stats)
      expect(card.querySelector(`[aria-label="${s.total} ${s.label}"]`), s.label).not.toBeNull();
    expect(CREATOR_ROLES).toHaveLength(6);
    const back = card.querySelector('.cc-back') as HTMLElement;
    for (const r of CREATOR_ROLES) expect(within(back).getByText(r)).toBeTruthy();
    expect(within(back).getAllByText('Parth')).toHaveLength(6);
    for (const name of ['PixiJS', 'Preact', 'Capacitor', 'fflate', 'Fredoka'])
      expect(back.textContent).toContain(name);
  });

  it('UI-58 Settings › Credits shows the card first and keeps Open-source licences under it', () => {
    const { container } = render(
      <Settings
        settings={defaultSave('2026-12-06T00:00:00.000Z').settings}
        version="0.0.0"
        coins={0}
        owned={[]}
        exportCode={() => ''}
        onImport={() => null}
        onReset={() => undefined}
        onReplayTour={() => undefined}
        onChange={() => undefined}
        onBack={() => undefined}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Credits' }));
    const page = container.querySelector('[data-screen="SETTINGS"]') as Element;
    const order = focusables(page).map(
      (el) => el.getAttribute('aria-label') ?? el.textContent.trim(),
    );
    expect(order[0]).toBe(CARD);
    expect(order[1]).toBe('Open-source licences');
    fireEvent.click(screen.getByRole('button', { name: 'Open-source licences' }));
    expect(screen.getByRole('heading', { name: 'Licences' })).toBeTruthy();
  });

  it('UI-59 clicking flips the card and back', () => {
    render(<CreatorCard reducedMotion={false} />);
    const card = screen.getByRole('button', { name: CARD });
    expect(card.getAttribute('aria-pressed')).toBe('false');
    expect(card.hasAttribute('data-flipped')).toBe(false);
    fireEvent.click(card);
    expect(card.getAttribute('aria-pressed')).toBe('true');
    expect(card.hasAttribute('data-flipped')).toBe(true);
    fireEvent.click(card);
    expect(card.hasAttribute('data-flipped')).toBe(false);
  });

  it('UI-59 countUp eases to the total and never passes it', () => {
    expect(COUNT_UP_MS).toBe(900);
    expect(countUp(500, 0)).toBe(0);
    expect(countUp(500, COUNT_UP_MS)).toBe(500);
    expect(countUp(500, 5000)).toBe(500);
    let last = 0;
    for (let ms = 0; ms <= COUNT_UP_MS; ms += 30) {
      const v = countUp(500, ms);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(last);
      expect(v).toBeLessThanOrEqual(500);
      last = v;
    }
    expect(countUp(500, COUNT_UP_MS / 2)).toBeGreaterThan(250); // ease-out: fast start
  });

  it('UI-59 Reduced motion shows the totals at once and keeps the card still', () => {
    render(<CreatorCard reducedMotion />);
    const card = screen.getByRole('button', { name: CARD });
    expect(card.classList.contains('still')).toBe(true);
    for (const s of creatorStats())
      expect(card.querySelector(`[aria-label="${s.total} ${s.label}"] .cc-num`)?.textContent).toBe(
        String(s.total),
      );
  });
});
