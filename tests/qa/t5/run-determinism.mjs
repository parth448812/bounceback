// Run the bundled probe in Node (V8) and in headless Chromium; write results JSON per engine.
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';
import { chromium } from '@playwright/test';
const here = new URL('.', import.meta.url);
const code = readFileSync(new URL('out/determinism.js', here), 'utf8');
const opts = {
  soakSeeds: Number(process.env.SEEDS ?? 20),
  soakTurns: Number(process.env.TURNS ?? 300),
};
const ctx = vm.createContext({ console, Date, JSON });
vm.runInContext(code, ctx);
const node = ctx.T5.runAll(opts);
writeFileSync(new URL('out/node.json', here), JSON.stringify(node));
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
const p = await b.newPage();
await p.addScriptTag({ content: code });
const chr = await p.evaluate((o) => globalThis.T5.runAll(o), opts);
await b.close();
writeFileSync(new URL('out/chromium.json', here), JSON.stringify(chr));
const report = (name, r) => {
  let bad = 0;
  for (const [k, v] of Object.entries(r.golden))
    if (JSON.stringify(v.got) !== JSON.stringify(v.want)) {
      bad++;
      console.log(name, 'golden mismatch', k);
    }
  let soakDiff = 0,
    turns = 0;
  for (const [k, v] of Object.entries(r.soak)) {
    turns += v.length;
    if (JSON.stringify(v) !== JSON.stringify(node.soak[k])) soakDiff++;
  }
  console.log(
    `${name}: golden ${Object.keys(r.golden).length} runs, ${bad} mismatched; soak ${Object.keys(r.soak).length} seeds/${turns} entries, ${soakDiff} differ from node; ${r.ms} ms`,
  );
};
report('node', node);
report('chromium', chr);
for (const [k, v] of Object.entries(node.soak)) console.log(k, v.at(-1));
