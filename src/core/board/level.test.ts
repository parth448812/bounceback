// Level format and guard (GDD §9.2, Tech Spec §9; Test Plan §4.11, §4.14).
import { describe, expect, it } from 'vitest';
import { formatCell, parseCell } from './codes';
import { LevelError, levelLayout, parseLevel, parseQueueCode, starsFor } from './level';

const E = ['.', '.', '.', '.', '.', '.', '.', '.', '.'];
const row = (s: string): string[] => s.trim().split(/\s+/);

/** A minimal valid raw level; `over` replaces fields. */
function raw(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 1,
    seed: 1,
    balls: 3,
    rows: [row('. . . . K . . . .'), row('. S5 . . . . . X .')],
    pieces: ['PB'],
    par3: 2,
    par2: 3,
    ...over,
  };
}

describe('level guard (Tech Spec §9)', () => {
  it('LVL-04 the cell parser round-trips every level code', () => {
    const codes = [
      '.',
      'S12',
      'TNE12',
      'TNW12',
      'TSE12',
      'TSW12',
      'B12',
      'X',
      'C12',
      'M>12',
      'M<12',
      '+',
      '$',
      'LH',
      'LV',
      'LX',
      'K',
      'PB',
      'PM/',
      'PM\\',
      'PD',
      'PS',
      'PA3',
      'PZ3',
    ];
    for (const c of codes) expect(formatCell(parseCell(c).cell), c).toBe(c);
  });

  it('LVL-04 rejects S0, Q3, TXX5, unpaired PA4 and S5#3 with row/col in the error', () => {
    const bad: [string, RegExp][] = [
      ['S0', /row 1, col 2/],
      ['Q3', /row 1, col 2/],
      ['TXX5', /row 1, col 2/],
      ['S5#3', /row 1, col 2/],
    ];
    for (const [code, where] of bad) {
      const rows = [row('. . . . K . . . .'), row(`. . ${code} . . . . . .`)];
      expect(() => parseLevel(raw({ rows })), code).toThrow(LevelError);
      expect(() => parseLevel(raw({ rows })), code).toThrow(where);
    }
    const unpaired = [row('. . . . K . . . .'), row('. PA4 . . . . . . .')];
    expect(() => parseLevel(raw({ rows: unpaired }))).toThrow(/PA4.*row 1, col 1/);
    const twoEntries = [row('PA1 . . . K . . . PZ1'), row('. PA1 . . . . . . .')];
    expect(() => parseLevel(raw({ rows: twoEntries }))).toThrow(LevelError);
  });

  it('COR-10 rejects a level with zero or two K cells', () => {
    expect(() => parseLevel(raw({ rows: [E, row('. S5 . . . . . . .')] }))).toThrow(/Core/);
    const two = [row('. . . . K . . . .'), row('. S5 . . . . . K .')];
    expect(() => parseLevel(raw({ rows: two }))).toThrow(/Core/);
    expect(parseLevel(raw()).rows).toHaveLength(2);
  });

  it('LVL-05 shape checks: rows of 9, par3 ≤ par2, counts and startRow', () => {
    expect(() => parseLevel(raw({ rows: [row('. . . K . . . .')] }))).toThrow(/9/);
    expect(() => parseLevel(raw({ par3: 4, par2: 3 }))).toThrow(/par/);
    expect(() => parseLevel(raw({ balls: 0 }))).toThrow(/balls/);
    expect(() => parseLevel(raw({ startRow: 11 }))).toThrow(/startRow/);
    expect(() => parseLevel(raw({ rows: 'nope' }))).toThrow(LevelError);
    expect(() => parseLevel(null)).toThrow(LevelError);
    expect(() => parseLevel(raw({ abilityHint: 'laser' }))).toThrow(/abilityHint/);
    const ok = parseLevel(raw({ abilityHint: 'pierce' }));
    expect(ok.startRow).toBe(4); // LEVEL_DEFAULT_START_ROW
    expect(ok.abilityHint).toBe('pierce');
  });

  it('LVL-07 queue codes map to piece types; bad codes are rejected', () => {
    const codes = ['PB', 'PM', 'PD', 'PA', 'PS'];
    expect(codes.map(parseQueueCode)).toEqual([
      'bumper',
      'mirror',
      'booster',
      'portal',
      'splitter',
    ]);
    expect(parseLevel(raw({ pieces: codes })).pieces).toEqual(codes);
    for (const bad of ['PM/', 'PA1', 'PZ', 'PX']) {
      expect(() => parseQueueCode(bad), bad).toThrow(LevelError);
      expect(() => parseLevel(raw({ pieces: ['PB', bad] })), bad).toThrow(/pieces\[1\]/);
    }
  });

  it('LVL-01 8 rows with startRow 4 sit at board rows −3..4 with offRows 3', () => {
    const rows = Array.from({ length: 8 }, (_, i) =>
      i === 0 ? row('. . . . K . . . .') : row(`. . . . . . . . S${i}`),
    );
    const lay = levelLayout(parseLevel(raw({ rows, startRow: 4 })));
    expect(lay.offRows).toBe(3);
    expect(lay.codes).toHaveLength((12 + 3) * 9);
    // Storage row 0 = board row −3 = level row 0 (the Core row); board row 4 = level row 7.
    expect(lay.codes.slice(0, 9)).toEqual(row('. . . . K . . . .'));
    expect(lay.codes.slice((4 + 3) * 9, (4 + 3) * 9 + 9)).toEqual(row('. . . . . . . . S7'));
    expect(lay.codes.slice((5 + 3) * 9).every((c) => c === '.')).toBe(true);
    // Short levels don't need hidden rows: 2 rows ending at row 4 → rows 3..4.
    const short = levelLayout(parseLevel(raw()));
    expect(short.offRows).toBe(0);
    expect(short.codes.slice(3 * 9, 4 * 9)).toEqual(row('. . . . K . . . .'));
  });

  it('LVL-03 stars: ≤ par3 → 3, ≤ par2 → 2, otherwise 1', () => {
    const lvl = parseLevel(raw({ par3: 4, par2: 6 }));
    expect([1, 4, 5, 6, 7, 40].map((t) => starsFor(lvl, t))).toEqual([3, 3, 2, 2, 1, 1]);
  });
});
