// Piece queue and endless bag (GDD §7.3, Tech Spec §5.6).
import {
  PIECE_BAG,
  PIECE_QUEUE_VISIBLE,
  PIECE_UNLOCK_CAP_TURN,
  PIECE_UNLOCK_TURN,
} from '../balance';
import { shuffleInPlace, type RngState } from '../rng';
import type { PieceType, RunState } from '../types';

type Pieces = RunState['pieces'];

function unlocked(t: PieceType, turn: number): boolean {
  return PIECE_UNLOCK_TURN[t] <= Math.min(turn, PIECE_UNLOCK_CAP_TURN);
}

/** Rebuild the bag from the unlocked types and shuffle it with `rngPieces`. */
export function refillBag(p: Pieces, turn: number, rng: RngState): void {
  p.bag.length = 0;
  for (const t of PIECE_BAG) if (unlocked(t, turn)) p.bag.push(t);
  shuffleInPlace(rng, p.bag);
  p.bagPos = 0;
}

/** Deal the next piece from the bag, refilling when it runs out. */
export function drawPiece(p: Pieces, turn: number, rng: RngState): PieceType {
  if (p.bagPos >= p.bag.length) refillBag(p, turn, rng);
  const t = p.bag[p.bagPos++];
  if (t === undefined) throw new Error('empty piece bag');
  return t;
}

/** Endless: top the visible queue up to 3. */
export function fillQueue(p: Pieces, turn: number, rng: RngState): void {
  while (p.queue.length < PIECE_QUEUE_VISIBLE) p.queue.push(drawPiece(p, turn, rng));
}

/** Drop the active piece after a commit (RULE-PC-04). */
export function advanceQueue(p: Pieces, endless: boolean, turn: number, rng: RngState): void {
  p.queue.shift();
  if (endless) fillQueue(p, turn, rng);
  else {
    const next = p.levelRemaining.shift();
    if (next !== undefined) p.queue.push(next);
  }
}
