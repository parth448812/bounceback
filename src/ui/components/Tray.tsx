import type { PieceType } from '../../core/index';
import { PIECE_NAME, PieceIcon } from './PieceIcon';

/**
 * Piece tray (GDD §10.1, UI-09, UI-26): a dock with the active piece, big and glowing, named and
 * with a "Drag ↑" cue, then the next 2 under a "Next" label. The whole active chip is the drag
 * handle (the pointer device hit-tests `tray-active`).
 */
export function Tray({ queue, active }: { queue: readonly PieceType[]; active: boolean }) {
  const first = queue[0];
  if (first === undefined) return <div class="tray tray-empty">No pieces</div>;
  const rest = queue.slice(1, 3);
  return (
    <div class={`tray${active ? '' : ' dim'}`} data-testid="tray">
      <div
        role="img"
        aria-label={`Active piece: ${PIECE_NAME[first]}`}
        data-shape={first}
        data-testid="tray-active"
        class="tray-active"
      >
        <div class="piece-card active">
          <i class="piece-glow" aria-hidden="true" />
          <PieceIcon type={first} />
        </div>
        <div class="tray-label" aria-hidden="true">
          <b>{PIECE_NAME[first]}</b>
          {active && (
            <span class="tray-cue" data-testid="tray-cue">
              <svg viewBox="0 0 12 16" aria-hidden="true">
                <path d="M6 15V3M1.5 7.5 6 3l4.5 4.5" />
              </svg>
              Drag to board
            </span>
          )}
        </div>
      </div>
      {rest.length > 0 && (
        <div class="tray-next">
          <span class="tray-next-label" aria-hidden="true">
            Next
          </span>
          <div class="tray-next-cards">
            {rest.map((type, i) => (
              <div
                key={i}
                role="img"
                aria-label={`${i === 0 ? 'Next' : 'Then'}: ${PIECE_NAME[type]}`}
                data-shape={type}
                class="piece-card next"
              >
                <PieceIcon type={type} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
