// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Coach } from './components/Coach';
import { GAME_TOUR, HOME_TOUR, gameTourStep } from './tour';

afterEach(cleanup);

describe('first-time tours (GDD §10.1)', () => {
  it('TOUR-02 gameTourStep moves on after a placement, then after firing', () => {
    const idle = { placed: false, resolving: false };
    expect(gameTourStep(0, idle)).toBe(0);
    expect(gameTourStep(0, { placed: true, resolving: false })).toBe(1);
    expect(gameTourStep(0, { placed: false, resolving: true })).toBe(1);
    expect(gameTourStep(1, { placed: true, resolving: false })).toBe(1);
    expect(gameTourStep(1, { placed: false, resolving: true })).toBe(2);
    expect(gameTourStep(2, idle)).toBe(2);
    expect(gameTourStep(2, { placed: true, resolving: true })).toBe(2);
  });

  it('TOUR-04 the Home tour covers the Core, Levels, Shop and Settings; the game tour three controls', () => {
    expect(HOME_TOUR.map((s) => s.target)).toEqual([
      '.core-button',
      '[data-tour="levels"]',
      '[data-tour="shop"]',
      '[data-tour="settings"]',
    ]);
    expect(HOME_TOUR.every((s) => s.title.length > 0 && s.text.length > 0)).toBe(true);
    expect(GAME_TOUR.map((s) => s.target)).toEqual([
      '[data-testid="tray-active"]',
      '[data-tour="board"]',
      '.ability-btn',
    ]);
    expect(GAME_TOUR.map((s) => s.auto === true)).toEqual([true, true, false]);
    expect(GAME_TOUR[0]?.hand).toBe('drag-piece');
    expect(GAME_TOUR[1]?.hand).toBe('aim');
  });

  it('TOUR-03 Coach shows each step, Next advances, the last step and Skip finish once', () => {
    const target = document.createElement('button');
    target.className = 'core-button';
    document.body.append(target);
    const onDone = vi.fn();
    const { container } = render(
      <Coach steps={HOME_TOUR} modal lastLabel="Let's play" onDone={onDone} />,
    );
    expect(screen.getByRole('dialog', { name: HOME_TOUR[0]?.title ?? '' })).toBeTruthy();
    expect(screen.getByText(HOME_TOUR[0]?.text ?? '')).toBeTruthy();
    expect(screen.getByLabelText('Step 1 of 4')).toBeTruthy();
    // The modal tour takes focus on its primary button.
    expect(document.activeElement?.textContent).toBe('Next');
    expect(container.querySelector('.coach-spot')).not.toBeNull();
    for (let i = 1; i < 4; i++) {
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(screen.getByLabelText(`Step ${i + 1} of 4`)).toBeTruthy();
      expect(screen.getByText(HOME_TOUR[i]?.text ?? '')).toBeTruthy();
    }
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: "Let's play" }));
    expect(onDone).toHaveBeenCalledOnce();
    cleanup();
    target.remove();
    const onSkip = vi.fn();
    render(<Coach steps={HOME_TOUR} modal lastLabel="Let's play" onDone={onSkip} />);
    // No target on the page: the card still shows (centred).
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));
    expect(onSkip).toHaveBeenCalledOnce();
  });

  it('TOUR-04 the game coach lets touches through and moves on by itself; Reduced motion hides the finger', () => {
    const tray = document.createElement('div');
    tray.setAttribute('data-testid', 'tray-active');
    const board = document.createElement('div');
    board.setAttribute('data-tour', 'board');
    document.body.append(tray, board);
    const onDone = vi.fn();
    const { container, rerender } = render(
      <Coach steps={GAME_TOUR} step={0} lastLabel="Got it" onDone={onDone} />,
    );
    expect(container.querySelector('.coach.passthrough')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    expect(container.querySelector('.coach-hand.drag-piece')).not.toBeNull();
    rerender(<Coach steps={GAME_TOUR} step={1} lastLabel="Got it" onDone={onDone} />);
    expect(container.querySelector('.coach-hand.aim')).not.toBeNull();
    rerender(<Coach steps={GAME_TOUR} step={1} reducedMotion lastLabel="Got it" onDone={onDone} />);
    expect(container.querySelector('.coach-hand')).toBeNull();
    rerender(<Coach steps={GAME_TOUR} step={2} lastLabel="Got it" onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(onDone).toHaveBeenCalledOnce();
    tray.remove();
    board.remove();
  });
});
