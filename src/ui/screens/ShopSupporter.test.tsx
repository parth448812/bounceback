// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Shop } from './Shop';

afterEach(cleanup);

const noop = () => undefined;
const products = [
  { id: 'coins.500', price: '$0.99' },
  { id: 'supporter', price: '$2.99' },
] as const;
const base = {
  coins: 5000,
  owned: ['ball.classic', 'trail.none'],
  equipped: { ball: 'ball.classic', trail: 'trail.none' },
  theme: 'midnight' as const,
  reducedMotion: false,
  onBuy: noop,
  onEquip: noop,
  onBack: noop,
};
const store = (supporter: boolean) => ({ available: true, supporter, products: [...products] });

const items = () => [...document.querySelectorAll('.shop-item')];
const names = () => items().map((li) => li.querySelector('.shop-name')?.textContent);

describe('Shop › Supporter items (GDD §13, RULE-META-08)', () => {
  it('UI-62 without Supporter, Prism Opal and Gilded show a Supporter badge and a lock, and Unlock opens the Supporter card', () => {
    const onBuy = vi.fn();
    render(<Shop {...base} store={store(false)} onBuy={onBuy} />);
    // Balls: right after Classic.
    expect(names().slice(0, 3)).toEqual(['Classic', 'Prism Opal', 'Cherry']);
    const ball = screen.getByTestId('supporter-item');
    expect(ball.classList.contains('locked')).toBe(true);
    expect(within(ball).getByText('Supporter')).toBeTruthy();
    expect(ball.querySelector('.sup-lock')).not.toBeNull();
    expect(ball.querySelector('.prev-art.spin svg')).not.toBeNull();
    expect(screen.queryByRole('button', { name: /^Buy Prism Opal/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Equip Prism Opal' })).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Unlock Prism Opal with the Supporter Pack' }),
    );
    expect(onBuy).not.toHaveBeenCalled();
    expect(screen.getByRole('tab', { name: 'Coins' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('supporter-card').classList.contains('spotlight')).toBe(true);
    // Themes: after the four built-ins.
    fireEvent.click(screen.getByRole('tab', { name: 'Themes' }));
    expect(names().slice(0, 6)).toEqual([
      'Midnight',
      'Sage',
      'Sand',
      'Origami Dusk',
      'Gilded',
      'Deep Sea',
    ]);
    const theme = screen.getByTestId('supporter-item');
    expect(theme.classList.contains('locked')).toBe(true);
    expect(within(theme).getByText('Supporter')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Unlock Gilded with the Supporter Pack' }));
    expect(screen.getByTestId('supporter-card').classList.contains('spotlight')).toBe(true);
  });

  it('UI-62 with Supporter they equip like any item and keep the badge; no store means locked', () => {
    const onEquip = vi.fn();
    const r = render(<Shop {...base} store={store(true)} onEquip={onEquip} />);
    const ball = screen.getByTestId('supporter-item');
    expect(ball.classList.contains('locked')).toBe(false);
    expect(ball.querySelector('.sup-lock')).toBeNull();
    expect(within(ball).getByText('Supporter')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Equip Prism Opal' }));
    expect(onEquip).toHaveBeenCalledWith('ball.supporter-prism');
    fireEvent.click(screen.getByRole('tab', { name: 'Themes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Equip Gilded' }));
    expect(onEquip).toHaveBeenCalledWith('theme.supporter-gilded');
    r.unmount();
    render(
      <Shop
        {...base}
        theme="supporter-gilded"
        equipped={{ ball: 'ball.supporter-prism', trail: 'trail.none' }}
        store={store(true)}
      />,
    );
    expect(screen.getByRole('button', { name: 'Prism Opal equipped' })).toBeTruthy();
    expect(screen.getByTestId('supporter-item').classList.contains('equipped')).toBe(true);
    fireEvent.click(screen.getByRole('tab', { name: 'Themes' }));
    expect(screen.getByRole('button', { name: 'Gilded equipped' })).toBeTruthy();
    cleanup();
    render(<Shop {...base} />);
    expect(screen.getByTestId('supporter-item').classList.contains('locked')).toBe(true);
  });
});
