import { describe, expect, it } from 'vitest';
import { formatCell, parseCell, snapshotCode } from './codes';

describe('cell codes (GDD §9.2, Tech Spec §6.1; M1 subset)', () => {
  it('SNP-01 codes round-trip with snapshot extras', () => {
    expect(parseCell('.')).toEqual({ cell: { kind: 'empty' }, hasId: false });
    const sq = parseCell('S5/9#3');
    expect(sq).toEqual({
      cell: { kind: 'block', id: 3, type: 'square', hp: 5, maxHp: 9, shape: 'square' },
      hasId: true,
    });
    expect(snapshotCode(sq.cell)).toBe('S5/9#3');
    expect(formatCell(sq.cell)).toBe('S5/9');
    expect(formatCell(parseCell('S12').cell)).toBe('S12');
    const ring = parseCell('+#2');
    expect(snapshotCode(ring.cell)).toBe('+#2');
    expect(snapshotCode(parseCell('.').cell)).toBe('.');
  });

  it('SNP-01 piece codes (PB, PM/, PM\\) round-trip with ids', () => {
    expect(parseCell('PB#4')).toEqual({
      cell: { kind: 'piece', id: 4, type: 'bumper' },
      hasId: true,
    });
    expect(parseCell('PM/').cell).toEqual({ kind: 'piece', id: 0, type: 'mirror', dir: '/' });
    expect(parseCell('PM\\#9').cell).toEqual({ kind: 'piece', id: 9, type: 'mirror', dir: '\\' });
    for (const code of ['PB#4', 'PM/#5', 'PM\\#6'])
      expect(snapshotCode(parseCell(code).cell)).toBe(code);
    expect(formatCell(parseCell('PM/#5').cell)).toBe('PM/');
    for (const bad of ['PM', 'PM|', 'PB1', 'P']) expect(() => parseCell(bad), bad).toThrow();
  });

  it('SNP-01 malformed codes are rejected', () => {
    for (const bad of ['S0', 'S05', 'Q3', '.#3', 'S5#0', 'S5#x', '', 'S5/0']) {
      expect(() => parseCell(bad), bad).toThrow();
    }
    expect(() => formatCell({ kind: 'core', id: 1, golden: false })).toThrow(/no code/);
  });
});
