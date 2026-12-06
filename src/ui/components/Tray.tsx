import type { PieceType } from '../../core/index';
import { PIECE_NAME, PieceIcon } from './PieceIcon';

const LABELS = ['Active piece', 'Next', 'Then'] as const;

/** Piece tray: the active piece card + the next 2 (GDD §10.1, UI-09). */
export function Tray({ queue, active }: { queue: readonly PieceType[]; active: boolean }) {
  if (queue.length === 0) return <div class="tray tray-empty">No pieces</div>;
  return (
    <div class="tray" data-testid="tray">
      {queue.slice(0, 3).map((type, i) => (
        <div
          key={i}
          role="img"
          aria-label={`${LABELS[i] ?? 'Then'}: ${PIECE_NAME[type]}`}
          data-shape={type}
          data-testid={i === 0 ? 'tray-active' : undefined}
          class={i === 0 ? `piece-card active${active ? '' : ' dim'}` : 'piece-card next'}
        >
          <PieceIcon type={type} />
        </div>
      ))}
    </div>
  );
}
