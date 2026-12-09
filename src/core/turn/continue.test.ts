// Endless difficulty starts and continuing after a loss (GDD §9.1, Tech Spec §5.9).
import { describe, expect, it } from 'vitest';
import {
  events,
  fireAndResolve,
  rowCodes,
  scenario,
  STRAIGHT_UP,
} from '../../../tests/support/index';
import { ENDLESS_DIFFICULTY } from '../balance';
import { spawnRowCodes } from '../board/spawn';
import { createRun, restoreRun, type GameEvent, type Run } from '../index';

const E = '. . . . . . . . .';
const rows = (spec: Record<number, string>, n = 12): string[] =>
  Array.from({ length: n }, (_, i) => spec[i] ?? E);
const of = <T extends GameEvent['t']>(evs: GameEvent[], t: T) =>
  evs.filter((e): e is Extract<GameEvent, { t: T }> => e.t === t);
const blocksIn = (run: Run, row: number): number =>
  rowCodes(run, row).filter((c) => /^[STBXCM]/.test(c)).length;

describe('Endless difficulty (RULE-END-05)', () => {
  it('END-01 Easy is the classic start: turn 1, 1 ball, one row at row 1 (same as no difficulty)', () => {
    const plain = createRun({ mode: { kind: 'endless' }, seed: 7, ability: 'powerShot' });
    const easy = createRun({
      mode: { kind: 'endless', difficulty: 'easy' },
      seed: 7,
      ability: 'powerShot',
    });
    expect(easy.state.turn).toBe(1);
    expect(easy.state.ballCount).toBe(1);
    expect(easy.snapshot().hash).toBe(plain.snapshot().hash);
    expect(rowCodes(easy, 1).map((c) => c.replace(/#\d+$/, ''))).toEqual(spawnRowCodes(1, 7));
    for (let r = 2; r < 12; r++) expect(rowCodes(easy, r)).toEqual(E.split(' '));
  });

  it('END-02 Medium and Hard start further in: their turn, ball count and pre-filled rows', () => {
    expect(ENDLESS_DIFFICULTY).toEqual({
      easy: { turn: 1, balls: 1, rows: 1 },
      medium: { turn: 10, balls: 10, rows: 4 },
      hard: { turn: 25, balls: 25, rows: 6 },
    });
    for (const d of ['medium', 'hard'] as const) {
      const cfg = ENDLESS_DIFFICULTY[d];
      const run = createRun({
        mode: { kind: 'endless', difficulty: d },
        seed: 3,
        ability: 'powerShot',
      });
      expect(run.state.turn).toBe(cfg.turn);
      expect(run.state.ballCount).toBe(cfg.balls);
      expect(rowCodes(run, 0)).toEqual(E.split(' '));
      // Row 1 holds the current turn's row, older (weaker) rows sit lower.
      for (let k = 0; k < cfg.rows; k++)
        expect(blocksIn(run, 1 + k), `${d} row ${1 + k}`).toBeGreaterThan(0);
      for (let r = cfg.rows + 1; r < 12; r++) expect(rowCodes(run, r)).toEqual(E.split(' '));
      const hp = (row: number): number =>
        Math.min(
          ...rowCodes(run, row)
            .map((c) => /^(?:S|T..|C|M.)(\d+)/.exec(c)?.[1])
            .filter((x): x is string => x !== undefined)
            .map(Number),
        );
      expect(hp(1)).toBeGreaterThanOrEqual(cfg.turn);
      expect(hp(cfg.rows)).toBeLessThan(cfg.turn);
    }
  });

  it('END-03 the difficulty survives a snapshot round trip and is part of the hash', () => {
    const run = createRun({
      mode: { kind: 'endless', difficulty: 'hard' },
      seed: 5,
      ability: 'powerShot',
    });
    const snap = run.snapshot();
    expect(snap.config).toEqual({ mode: 'endless', difficulty: 'hard' });
    const back = restoreRun(snap);
    expect(back.config.mode).toEqual({ kind: 'endless', difficulty: 'hard' });
    expect(back.snapshot().hash).toBe(snap.hash);
    const easy = createRun({ mode: { kind: 'endless' }, seed: 5, ability: 'powerShot' });
    expect(easy.snapshot().config).toEqual({ mode: 'endless' });
  });
});

describe('continue after a loss (RULE-END-06)', () => {
  function lost(): Run {
    const run = scenario({
      rows: rows({
        2: 'S50 . . . . . . . .',
        8: '. S50 . . . . . . .',
        9: '. . S50 . PB . . . .',
        10: 'S50 . . . . . . . .',
      }),
    });
    fireAndResolve(run, STRAIGHT_UP);
    expect(run.state.phase).toBe('LOST');
    events(run);
    return run;
  }

  it('TRN-15 revive wipes rows 9–11, finishes the turn and plays on; Levels and live runs refuse', () => {
    const run = lost();
    expect(run.revive()).toEqual({ ok: true, value: undefined });
    const evs = events(run);
    expect(of(evs, 'revived')).toEqual([{ t: 'revived', turn: 1 }]);
    // The turn that was lost finishes: next turn, new row at row 1, rows 9–11 empty.
    expect(run.state.phase).toBe('AIMING');
    expect(run.state.turn).toBe(2);
    expect(run.state.revives).toBe(1);
    for (const r of [9, 10, 11]) expect(rowCodes(run, r)).toEqual(E.split(' '));
    expect(rowCodes(run, 3)[0]).toBe('S50');
    expect(blocksIn(run, 1)).toBeGreaterThan(0);
    expect(of(evs, 'blockDestroyed').every((e) => e.cause === 'revive')).toBe(true);
    expect(of(evs, 'blockDestroyed')).toHaveLength(3);
    expect(of(evs, 'turnEnded')).toHaveLength(1);
    expect(run.snapshot().revives).toBe(1);
    expect(restoreRun(run.snapshot()).state.revives).toBe(1);

    // Not lost → WRONG_PHASE; a level → NOT_ENDLESS.
    expect(run.revive()).toEqual({ ok: false, error: 'WRONG_PHASE' });
    const level = scenario({
      mode: 'level',
      rows: rows({ 0: '. . . . K . . . .', 10: 'S50 . . . . . . . .' }),
    });
    fireAndResolve(level, STRAIGHT_UP);
    expect(level.state.phase).toBe('LOST');
    expect(level.revive()).toEqual({ ok: false, error: 'NOT_ENDLESS' });
  });
});
