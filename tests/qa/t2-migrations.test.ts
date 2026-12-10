// QA Track 2: migration and load robustness sweep. For each stored-save fixture (v1..v4) and a
// full v5 save, damage one field at a time (delete it, null it, wrong type) and record whether
// the whole save would be thrown away (parseSave → null → "Save data was reset"). Reports the
// fields whose damage wipes all progress; asserts only that every untouched fixture loads.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaultSave, parseSave } from '../../src/meta/save';

type J = Record<string, unknown>;
const fixture = (v: number): J =>
  JSON.parse(
    readFileSync(new URL(`../../src/meta/fixtures/save.v${v}.json`, import.meta.url), 'utf8'),
  ) as J;

function leaves(x: unknown, path: string[] = []): string[][] {
  if (typeof x !== 'object' || x === null) return [path];
  const out: string[][] = path.length ? [path] : [];
  for (const k of Object.keys(x)) out.push(...leaves((x as J)[k], [...path, k]));
  return out;
}

function damaged(base: J, path: string[], how: 'delete' | 'null' | 'string'): J {
  const c = structuredClone(base);
  let o: J = c;
  for (const k of path.slice(0, -1)) o = o[k] as J;
  const last = path[path.length - 1] as string;
  if (how === 'delete') Reflect.deleteProperty(o, last);
  else o[last] = how === 'null' ? null : 'x';
  return c;
}

describe('QA-T2 migrations sweep', () => {
  it('QA-T2-MIG every fixture loads; report fields whose damage wipes the save', () => {
    const report: string[] = [];
    const saves: [string, J][] = [1, 2, 3, 4].map((v) => [`v${v}`, fixture(v)]);
    const v5 = defaultSave('2026-12-10T00:00:00.000Z') as unknown as J;
    v5['coins'] = 777;
    v5['levels'] = { '1': { stars: 3, bestTurns: 2 } };
    saves.push(['v5', v5]);
    for (const [name, base] of saves) {
      expect(parseSave(JSON.stringify(base)), `${name} loads`).not.toBeNull();
      const wipes: string[] = [];
      for (const p of leaves(base)) {
        if (p[0] === 'version' || p[0] === 'activeRun') continue;
        for (const how of ['delete', 'null', 'string'] as const)
          if (parseSave(JSON.stringify(damaged(base, p, how))) === null)
            wipes.push(`${p.join('.')}:${how}`);
      }
      report.push(
        `${name}: ${wipes.length} single-field damages wipe the save → ${wipes.join(', ')}`,
      );
    }
    if (process.env['QA_T2_REPORT']) throw new Error(report.join('\n\n'));
  });
});
