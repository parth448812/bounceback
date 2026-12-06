import type { PieceType } from '../../core/index';

export const PIECE_NAME: Readonly<Record<PieceType, string>> = {
  bumper: 'Bumper',
  mirror: 'Mirror',
  booster: 'Booster',
  portal: 'Portal',
  splitter: 'Splitter',
};

/** Distinct silhouettes per piece type (UI-09). */
export function PieceIcon({ type }: { type: PieceType }) {
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
      {type === 'bumper' && <circle cx="50" cy="50" r="30" class="piece-bumper" />}
      {type === 'mirror' && <line x1="18" y1="82" x2="82" y2="18" class="piece-mirror" />}
      {type === 'booster' && <polygon points="50,15 80,80 20,80" class="piece-booster" />}
      {type === 'portal' && <ellipse cx="50" cy="50" rx="30" ry="18" class="piece-portal" />}
      {type === 'splitter' && (
        <path d="M50 85 L50 50 L20 20 M50 50 L80 20" class="piece-splitter" />
      )}
    </svg>
  );
}
