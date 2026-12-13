// Rewind a turn (GDD RULE-TURN-08): the ⟲ glyph and the lose screens' Rewind last turn button.

/** The ⟲ glyph of the Rewind chip and buttons (RULE-TURN-08). */
export function RewindGlyph() {
  return (
    <svg class="rewind-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12a7 7 0 1 0 2.05-4.95" />
      <path d="M4 4.5v4.2h4.2" />
    </svg>
  );
}

/** "⟲ Rewind last turn · price" on the lose screens (RULE-TURN-08); disabled when short. */
export function RewindLast(p: {
  price: number;
  wallet: number;
  onRewind?: (() => void) | undefined;
}) {
  const short = p.price - p.wallet;
  return (
    <button
      type="button"
      class="rewind-last"
      aria-label={`Rewind last turn for ${p.price} coins`}
      disabled={short > 0}
      onClick={p.onRewind}
    >
      <RewindGlyph />
      <span>Rewind last turn</span>
      <span class="price">
        <i class="coin-dot" aria-hidden="true" />
        {p.price}
      </span>
      {short > 0 && <small> · Need {short} more</small>}
    </button>
  );
}
