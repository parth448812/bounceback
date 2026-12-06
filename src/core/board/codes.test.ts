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
  });

  it('SNP-01 M4 codes (blocks, pickups, cores, pieces) round-trip with ids', () => {
    const codes = [
      'TNE5/9#3',
      'TNW1/1#4',
      'TSE7/7#5',
      'TSW2/4#6',
      'B12/12#7',
      'X#8',
      'C7/9#9',
      'M>5/5#10',
      'M<3/4#11',
      '$#12',
      'LH#13',
      'LV#14',
      'LX#15',
      'G#16',
      'K#17',
      'PD#18',
      'PS#19',
      'PA1#20',
      'PZ1#21',
      'PA12#22',
      'PZ12#23',
    ];
    for (const code of codes) expect(snapshotCode(parseCell(code).cell), code).toBe(code);
    expect(parseCell('TNE5').cell).toEqual({
      kind: 'block',
      id: 0,
      type: 'triangle',
      hp: 5,
      maxHp: 5,
      shape: 'triNE',
    });
    expect(parseCell('X').cell).toMatchObject({ kind: 'block', type: 'steel', hp: Infinity });
    expect(parseCell('M<4').cell).toMatchObject({ type: 'moving', moveDir: -1, shape: 'square' });
    expect(parseCell('M>4').cell).toMatchObject({ type: 'moving', moveDir: 1 });
    expect(parseCell('LX').cell).toEqual({
      kind: 'pickup',
      id: 0,
      type: 'laserX',
      firedThisTurn: false,
    });
    expect(parseCell('G').cell).toEqual({ kind: 'core', id: 0, golden: true });
    expect(parseCell('K').cell).toEqual({ kind: 'core', id: 0, golden: false });
    expect(parseCell('PA3').cell).toEqual({ kind: 'piece', id: 0, type: 'portalEntry', pair: 3 });
    expect(parseCell('PZ3').cell).toEqual({ kind: 'piece', id: 0, type: 'portalExit', pair: 3 });
    for (const [code, out] of [
      ['TSW4', 'TSW4'],
      ['B6/9', 'B6/9'],
      ['X', 'X'],
      ['C3', 'C3'],
      ['M>2', 'M>2'],
      ['$', '$'],
      ['LV', 'LV'],
      ['PD', 'PD'],
      ['PS', 'PS'],
      ['PA2', 'PA2'],
      ['PZ2', 'PZ2'],
      ['G', 'G'],
    ] as const)
      expect(formatCell(parseCell(code).cell)).toBe(out);
    for (const bad of [
      'T5',
      'TXX5',
      'M5',
      'M^5',
      'L',
      'LQ',
      'PA',
      'PA0',
      'PZ',
      'X5',
      'B0',
      'C',
      'KK',
    ])
      expect(() => parseCell(bad), bad).toThrow();
  });
});
