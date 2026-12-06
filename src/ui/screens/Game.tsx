import type { HudView } from '../model';
import { Tray } from '../components/Tray';

export interface GameProps {
  hud: HudView;
  leftHanded: boolean;
  onPause: () => void;
  onTurbo: () => void;
  onRecall: () => void;
}

/**
 * The DOM layer over the board (ADR 0006): top HUD, piece tray, bottom bar. Positions come from
 * render/layout via CSS variables; the board itself is the Pixi canvas underneath.
 */
export function Game({ hud, leftHanded, onPause, onTurbo, onRecall }: GameProps) {
  return (
    <div class={`game${leftHanded ? ' left-handed' : ''}`} data-screen="GAME" data-testid="game">
      <header class="hud" data-testid="hud">
        <button type="button" class="icon" aria-label="Pause" onClick={onPause}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        </button>
        <div class="hud-title" data-testid="turn">
          Endless · Turn {hud.turn}
        </div>
        <div class="hud-balls" aria-label={`${hud.balls} balls`}>
          ●&nbsp;{hud.balls}
        </div>
      </header>
      <div class="tray-area" data-testid="tray-area">
        <Tray queue={hud.queue} active={!hud.resolving} />
      </div>
      <footer class="bottom-bar" data-testid="bottom-bar">
        <div class="bar-side" />
        <div class="bar-side bar-actions">
          {hud.resolving && (
            <button
              type="button"
              class={`pill${hud.turbo ? ' on' : ''}`}
              aria-pressed={hud.turbo ? 'true' : 'false'}
              aria-label="Fast-forward"
              onClick={onTurbo}
            >
              ▶▶
            </button>
          )}
          {hud.resolving && hud.canRecall && (
            <button type="button" class="pill" aria-label="Recall" onClick={onRecall}>
              ⤓ Recall
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
