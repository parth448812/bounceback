// @vitest-environment happy-dom
// Rewind a turn (GDD RULE-TURN-08): the undo chip, its confirm card and the lose screens (RWD-07).
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Game } from './screens/Game';
import { LevelResults } from './screens/LevelResults';
import { Results } from './screens/Results';

afterEach(cleanup);

const noop = () => undefined;
const hud = {
  turn: 5,
  balls: 5,
  coins: 1,
  resolving: false,
  canRecall: false,
  turbo: false,
  queue: ['bumper', 'mirror', 'portal'] as const,
  placing: false,
  portalExit: false,
  placed: false,
  ability: { id: 'powerShot' as const, charge: 0, cap: 50, armed: false },
  danger: false,
  level: null,
  abilityPrice: 15,
  wallet: 100,
  aimDeg: 80,
  rewind: { price: 20, turn: 4 },
};
const gameProps = {
  leftHanded: false,
  onPause: noop,
  onTurbo: noop,
  onRecall: noop,
  onAbility: noop,
  onFire: noop,
};

describe('rewind UI (RWD-07)', () => {
  it('RWD-07 the ⟲ chip shows its price while aiming with an offer, and not while balls fly or without one', () => {
    render(<Game {...gameProps} hud={hud} />);
    const chip = screen.getByRole('button', { name: 'Rewind to turn 4 for 20 coins' });
    expect(chip.textContent).toContain('20');
    cleanup();
    render(<Game {...gameProps} hud={{ ...hud, resolving: true }} />);
    expect(screen.queryByRole('button', { name: /^Rewind/ })).toBeNull();
    cleanup();
    render(<Game {...gameProps} hud={{ ...hud, rewind: null }} />);
    expect(screen.queryByRole('button', { name: /^Rewind/ })).toBeNull();
  });

  it('RWD-07 tapping the chip asks first: Cancel closes, Rewind pays once', () => {
    const onRewind = vi.fn();
    render(<Game {...gameProps} hud={hud} onRewind={onRewind} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rewind to turn 4 for 20 coins' }));
    const card = screen.getByRole('dialog', { name: 'Rewind to turn 4?' });
    expect(card.textContent).toContain(
      'Board, balls and your piece go back to before your last shot.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onRewind).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Rewind to turn 4 for 20 coins' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rewind · 20 coins' }));
    expect(onRewind).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('RWD-07 with too few coins the card says how many more and its button is disabled', () => {
    const onRewind = vi.fn();
    render(<Game {...gameProps} hud={{ ...hud, wallet: 12 }} onRewind={onRewind} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rewind to turn 4 for 20 coins' }));
    const pay = screen.getByRole<HTMLButtonElement>('button', { name: 'Rewind · 20 coins' });
    expect(pay.disabled).toBe(true);
    expect(screen.getByRole('dialog').textContent).toContain('Need 8 more');
  });

  it('RWD-07 Run over and the level lose screen offer "Rewind last turn"', () => {
    const onRewind = vi.fn();
    render(
      <Results
        score={9}
        best={9}
        newBest={false}
        coins={3}
        wallet={100}
        continuePrice={null}
        rewindPrice={20}
        onRewind={onRewind}
        onPlayAgain={noop}
        onHome={noop}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Rewind last turn for 20 coins' }));
    expect(onRewind).toHaveBeenCalledTimes(1);
    cleanup();
    render(
      <LevelResults
        level={3}
        title="Bank shot"
        won={false}
        stars={0}
        turns={4}
        coins={0}
        reason="crushed"
        hasNext={false}
        unlocked={null}
        wallet={5}
        rewindPrice={20}
        onRewind={onRewind}
        onNext={noop}
        onRetry={noop}
        onMap={noop}
      />,
    );
    const b = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Rewind last turn for 20 coins',
    });
    expect(b.disabled).toBe(true);
    expect(b.textContent).toContain('Need 15 more');
  });
});
