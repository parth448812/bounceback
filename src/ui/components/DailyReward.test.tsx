// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../screens/Game';
import { DAILY_CLAIM_MS, DailyReward } from './DailyReward';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const noop = () => undefined;

describe('Daily reward card (GDD RULE-META-10)', () => {
  it('DLY-03 a 7-day strip: claimed days checked, today glowing, day 7 with the free power-up; VoiceOver names it', () => {
    render(<DailyReward day={3} coins={20} freeAbility={false} reducedMotion onClaim={noop} />);
    const card = screen.getByRole('dialog', { name: 'Daily reward, day 3 of 7, 20 coins' });
    const tiles = card.querySelectorAll('[data-testid="daily-day"]');
    expect(tiles).toHaveLength(7);
    expect([...tiles].map((t) => t.className.includes('claimed'))).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(tiles[2]?.getAttribute('aria-current')).toBe('date');
    expect(tiles[2]?.textContent).toContain('20');
    expect(tiles[6]?.textContent).toMatch(/100/);
    expect(tiles[6]?.textContent).toMatch(/power-up/i);
    expect(screen.getByRole('button', { name: 'Claim 20 coins' })).toBeTruthy();
  });

  it('DLY-03 Claim plays the coin burst, then claims once; under Reduced motion it claims at once', () => {
    vi.useFakeTimers();
    const onClaim = vi.fn();
    const { unmount } = render(
      <DailyReward day={7} coins={100} freeAbility reducedMotion={false} onClaim={onClaim} />,
    );
    const btn = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Claim 100 coins and a free power-up',
    });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(document.querySelector('.daily-burst')).toBeTruthy();
    expect(onClaim).not.toHaveBeenCalled();
    vi.advanceTimersByTime(DAILY_CLAIM_MS);
    expect(onClaim).toHaveBeenCalledOnce();
    unmount();
    const still = vi.fn();
    render(<DailyReward day={1} coins={10} freeAbility={false} reducedMotion onClaim={still} />);
    fireEvent.click(screen.getByRole('button', { name: 'Claim 10 coins' }));
    expect(still).toHaveBeenCalledOnce();
    expect(document.querySelector('.daily-burst')).toBeNull();
  });

  it("DLY-03 UI-08 the card takes focus, and on Claim hands it back to Home's first control", () => {
    const home = document.createElement('div');
    home.dataset['screen'] = 'HOME';
    const endless = document.createElement('button');
    endless.textContent = 'Endless';
    home.append(endless);
    document.body.append(home);
    const { rerender } = render(
      <DailyReward day={1} coins={10} freeAbility={false} reducedMotion onClaim={noop} />,
    );
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Claim 10 coins' }));
    rerender(<></>);
    expect(document.activeElement).toBe(endless);
    home.remove();
  });

  it('DLY-03 a stored free power-up makes the buy chip read "Use free power-up" at no cost', () => {
    const hud = {
      turn: 4,
      balls: 5,
      coins: 2,
      resolving: false,
      canRecall: false,
      turbo: false,
      queue: ['bumper'] as const,
      placing: false,
      portalExit: false,
      placed: false,
      ability: { id: 'powerShot' as const, charge: 40, cap: 100, armed: false },
      danger: false,
      level: null,
      abilityPrice: 0,
      wallet: 0,
      freeAbility: true,
    };
    const onBuy = vi.fn();
    render(
      <Game
        hud={hud}
        leftHanded={false}
        onPause={noop}
        onTurbo={noop}
        onRecall={noop}
        onAbility={noop}
        onBuyAbility={onBuy}
        onFire={noop}
      />,
    );
    const chip = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Use free power-up: Power Shot',
    });
    expect(chip.disabled).toBe(false);
    expect(chip.textContent).toMatch(/free/i);
    fireEvent.click(chip);
    expect(onBuy).toHaveBeenCalledOnce();
  });
});
