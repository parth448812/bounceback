// QA Track 5 probe (qa/ branch only, never main): run the golden replays and 20 long seeded
// Endless runs inside the browser engine and compare every per-turn hash with Node's.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test.setTimeout(600_000);

test('QA-T5 golden + soak hashes in this engine match Node', async ({ page, browserName }) => {
  execFileSync(process.execPath, ['tests/qa/t5/bundle.mjs'], { stdio: 'inherit' });
  const code = readFileSync('tests/qa/t5/out/determinism.js', 'utf8');
  const node = JSON.parse(readFileSync('tests/qa/t5/expected-node.json', 'utf8')) as {
    soak: Record<string, string[]>;
  };
  await page.goto('about:blank');
  await page.addScriptTag({ content: code });
  const got = await page.evaluate(() => {
    const g = globalThis as unknown as {
      T5: { runAll(o: { soakSeeds: number; soakTurns: number }): unknown };
    };
    return g.T5.runAll({ soakSeeds: 20, soakTurns: 300 });
  });
  const r = got as {
    golden: Record<string, { got: string[]; want: string[] }>;
    soak: Record<string, string[]>;
    ms: number;
  };
  const summary = {
    engine: browserName,
    ms: r.ms,
    goldenMismatch: Object.entries(r.golden)
      .filter(([, v]) => JSON.stringify(v.got) !== JSON.stringify(v.want))
      .map(([k, v]) => {
        const i = v.got.findIndex((h, j) => h !== v.want[j]);
        return `${k} first diff at turn ${i + 1}`;
      }),
    soakMismatch: Object.entries(r.soak)
      .filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(node.soak[k]))
      .map(
        ([k, v]) =>
          `${k} first diff at entry ${v.findIndex((h, j) => h !== node.soak[k]?.[j]) + 1}`,
      ),
  };
  console.log(`QA-T5 ${JSON.stringify(summary)}`);
  expect(summary.goldenMismatch).toEqual([]);
  expect(summary.soakMismatch).toEqual([]);
});
