import { describe, expect, it } from 'vitest';
import { scenario } from '../../../tests/support/index';
import { dangerColumns } from '../index';

const E = '. . . . . . . . .';
const rows = (spec: Record<number, string>): string[] =>
  Array.from({ length: 12 }, (_, i) => spec[i] ?? E);

describe('danger detection (GDD §11)', () => {
  it('DNG-01 lists row-10 columns holding a lethal block or the Core', () => {
    const out: number[] = [];
    expect(dangerColumns(scenario().state, out)).toBe(0);
    expect(out).toEqual([]);

    const run = scenario({
      rows: rows({
        9: 'S3 . . . . . . . .',
        10: '. S2 X PB + K . $ G',
      }),
    });
    expect(dangerColumns(run.state, out)).toBe(2);
    expect(out).toEqual([1, 5]);

    const t = scenario({ rows: rows({ 10: 'TNE2 . . . . . . . B4' }) });
    expect(dangerColumns(t.state, out)).toBe(2);
    expect(out).toEqual([0, 8]);

    const safe = scenario({ rows: rows({ 10: 'X PB + $ G . . . .' }) });
    expect(dangerColumns(safe.state, out)).toBe(0);
    expect(out).toEqual([]);
  });
});
