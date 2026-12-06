import { describe, expect, it } from 'vitest';
import { __testing, scenario } from '../../tests/support/index';
import type { PieceType, Run } from '../core/index';
import { PlacementController } from './placement';

function setup(queue: PieceType[] = ['mirror', 'bumper'], rows: string[] = []) {
  const run = scenario({ rows });
  __testing.setQueue(run, queue);
  const pc = new PlacementController(() => run);
  return { run, pc };
}
const tentative = (r: Run) => r.state.pieces.tentative;

describe('placement controller (Tech Spec §7.3)', () => {
  it('INP-06 the cursor clamps to rows 1–10 (Endless) and cols 0–8', () => {
    const { pc } = setup();
    pc.handle({ t: 'PlaceMode', on: true });
    expect(pc.state).toBe('PLACING');
    for (let i = 0; i < 20; i++) pc.handle({ t: 'CursorMove', dx: -1, dy: -1 });
    expect(pc.cursor).toEqual({ row: 1, col: 0 });
    for (let i = 0; i < 20; i++) pc.handle({ t: 'CursorMove', dx: 1, dy: 1 });
    expect(pc.cursor).toEqual({ row: 10, col: 8 });
  });

  it('INP-06 Place on a valid cell sets the tentative placement and returns to IDLE', () => {
    const { run, pc } = setup();
    pc.handle({ t: 'PlaceMode', on: true });
    pc.handle({ t: 'CursorTo', cell: { row: 4, col: 2 } });
    expect(pc.cursorValid()).toBe(true);
    pc.handle({ t: 'Place' });
    expect(tentative(run)).toEqual({ type: 'mirror', at: { row: 4, col: 2 }, dir: '/' });
    expect(pc.state).toBe('IDLE');
  });

  it('INP-06 Place on an invalid cell is refused (occupied, danger row, off board)', () => {
    const { run, pc } = setup(['bumper'], ['. . S4 . . . . . .']);
    pc.handle({ t: 'PlaceMode', on: true });
    for (const cell of [{ row: 0, col: 2 }, { row: 11, col: 3 }, null]) {
      pc.handle({ t: 'CursorTo', cell });
      expect(pc.cursorValid()).toBe(false);
      pc.handle({ t: 'Place' });
      expect(tentative(run)).toBeNull();
      expect(pc.state).toBe('PLACING');
    }
  });

  it('INP-06 Rotate flips a tentative mirror; Place on the mirror itself rotates it', () => {
    const { run, pc } = setup();
    pc.handle({ t: 'PlaceMode', on: true });
    pc.handle({ t: 'CursorTo', cell: { row: 3, col: 3 } });
    pc.handle({ t: 'Place' });
    pc.handle({ t: 'Rotate' });
    expect(tentative(run)).toEqual({ type: 'mirror', at: { row: 3, col: 3 }, dir: '\\' });
    pc.handle({ t: 'PlaceMode', on: true });
    expect(pc.cursor).toEqual({ row: 3, col: 3 });
    pc.handle({ t: 'Place' });
    expect(tentative(run)).toEqual({ type: 'mirror', at: { row: 3, col: 3 }, dir: '/' });
  });

  it('INP-06 moving a tentative piece keeps its rotation; TakeBack clears it', () => {
    const { run, pc } = setup();
    pc.handle({ t: 'PlaceMode', on: true });
    pc.handle({ t: 'CursorTo', cell: { row: 3, col: 3 } });
    pc.handle({ t: 'Place' });
    pc.handle({ t: 'Rotate' });
    pc.handle({ t: 'PlaceMode', on: true });
    pc.handle({ t: 'CursorTo', cell: { row: 5, col: 1 } });
    pc.handle({ t: 'Place' });
    expect(tentative(run)).toEqual({ type: 'mirror', at: { row: 5, col: 1 }, dir: '\\' });
    pc.handle({ t: 'TakeBack' });
    expect(tentative(run)).toBeNull();
    expect(pc.state).toBe('IDLE');
  });

  it('INP-06 PlaceMode(off) and Back leave place mode without changing the placement', () => {
    const { run, pc } = setup(['bumper']);
    pc.handle({ t: 'PlaceMode', on: true });
    pc.handle({ t: 'PlaceMode', on: false });
    expect(pc.state).toBe('IDLE');
    pc.handle({ t: 'PlaceMode', on: true });
    expect(pc.handle({ t: 'Back' })).toBe(true);
    expect(pc.state).toBe('IDLE');
    expect(pc.handle({ t: 'Back' })).toBe(false); // not consumed when idle
    expect(tentative(run)).toBeNull();
  });

  it('INP-06 no piece left → PlaceMode stays IDLE', () => {
    const { pc } = setup([]);
    pc.handle({ t: 'PlaceMode', on: true });
    expect(pc.state).toBe('IDLE');
  });

  it('INP-06 ghost describes the cursor piece and its validity', () => {
    const { pc } = setup(['bumper'], ['. . S4 . . . . . .']);
    expect(pc.ghost()).toBeNull();
    pc.handle({ t: 'PlaceMode', on: true });
    pc.handle({ t: 'CursorTo', cell: { row: 0, col: 2 } });
    expect(pc.ghost()).toEqual({ type: 'bumper', at: { row: 0, col: 2 }, valid: false });
    pc.handle({ t: 'CursorTo', cell: { row: 1, col: 2 } });
    expect(pc.ghost()).toEqual({ type: 'bumper', at: { row: 1, col: 2 }, valid: true });
  });

  it('INP-07 portal flow: PLACING_ENTRY → PLACING_EXIT → setPlacement({type: portal})', () => {
    const { run, pc } = setup(['portal']);
    pc.handle({ t: 'PlaceMode', on: true });
    expect(pc.state).toBe('PLACING_ENTRY');
    pc.handle({ t: 'CursorTo', cell: { row: 2, col: 1 } });
    pc.handle({ t: 'Place' });
    expect(pc.state).toBe('PLACING_EXIT');
    expect(tentative(run)).toBeNull();
    pc.handle({ t: 'Place' }); // same cell → refused
    expect(pc.state).toBe('PLACING_EXIT');
    pc.handle({ t: 'CursorTo', cell: { row: 6, col: 5 } });
    pc.handle({ t: 'Place' });
    expect(tentative(run)).toEqual({
      type: 'portal',
      entry: { row: 2, col: 1 },
      exit: { row: 6, col: 5 },
    });
    expect(pc.state).toBe('IDLE');
  });

  it('INP-07 Back from PLACING_EXIT returns to PLACING_ENTRY', () => {
    const { pc } = setup(['portal']);
    pc.handle({ t: 'PlaceMode', on: true });
    pc.handle({ t: 'CursorTo', cell: { row: 2, col: 1 } });
    pc.handle({ t: 'Place' });
    pc.handle({ t: 'Back' });
    expect(pc.state).toBe('PLACING_ENTRY');
  });
});
