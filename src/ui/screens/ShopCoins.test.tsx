// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Shop } from './Shop';

afterEach(cleanup);

const noop = () => undefined;
const products = [
  { id: 'coins.500', price: '$0.99' },
  { id: 'coins.1500', price: '$2.99' },
  { id: 'coins.3500', price: '$4.99' },
  { id: 'coins.8000', price: '$9.99' },
  { id: 'supporter', price: '$2.99' },
] as const;
const base = {
  coins: 40,
  owned: ['ball.classic', 'trail.none'],
  equipped: { ball: 'ball.classic', trail: 'trail.none' },
  theme: 'midnight' as const,
  reducedMotion: true,
  onBuy: noop,
  onEquip: noop,
  onBack: noop,
};

function openCoins() {
  fireEvent.click(screen.getByRole('tab', { name: 'Coins' }));
}

describe('Shop › Coins (GDD §13, RULE-META-07..09)', () => {
  it('UI-61 the Coins tab lists four packs with store prices, the Supporter card, Restore, Redeem code and the device note', () => {
    const onBuyProduct = vi.fn();
    const onRestore = vi.fn();
    const onRedeem = vi.fn();
    render(
      <Shop
        {...base}
        store={{ available: true, supporter: false, products: [...products] }}
        onBuyProduct={onBuyProduct}
        onRestore={onRestore}
        onRedeem={onRedeem}
      />,
    );
    openCoins();
    const panel = screen.getByRole('tabpanel');
    const packs = within(panel).getAllByTestId('coin-pack');
    expect(packs.map((p) => p.querySelector('.pack-name')?.textContent)).toEqual([
      'Pouch of Coins',
      'Bag of Coins',
      'Chest of Coins',
      'Vault of Coins',
    ]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Buy Bag of Coins, 1,500 coins, for $2.99' }),
    );
    expect(onBuyProduct).toHaveBeenCalledWith('coins.1500');
    const sup = within(panel).getByTestId('supporter-card');
    expect(sup.textContent).toMatch(/1,000 coins/);
    expect(sup.textContent).toMatch(/Supporter ball/);
    fireEvent.click(within(sup).getByRole('button', { name: 'Buy Supporter Pack for $2.99' }));
    expect(onBuyProduct).toHaveBeenCalledWith('supporter');
    fireEvent.click(screen.getByRole('button', { name: 'Restore purchases' }));
    expect(onRestore).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Redeem code' }));
    expect(onRedeem).toHaveBeenCalledOnce();
    expect(panel.textContent).toContain(
      'Bought coins live on this device. Use Export save to keep them.',
    );
  });

  it('UI-61 an owned Supporter pack says thank you; an unavailable store sells nothing', () => {
    const { unmount } = render(
      <Shop {...base} store={{ available: true, supporter: true, products: [...products] }} />,
    );
    openCoins();
    const sup = screen.getByTestId('supporter-card');
    expect(sup.textContent).toMatch(/Thank you/);
    expect(within(sup).queryByRole('button', { name: /^Buy / })).toBeNull();
    unmount();
    render(<Shop {...base} store={{ available: false, supporter: false, products: [] }} />);
    openCoins();
    expect(screen.getByRole('tabpanel').textContent).toContain('Store unavailable');
    expect(screen.queryAllByRole('button', { name: /^Buy .* for \$/ })).toHaveLength(0);
  });
});
