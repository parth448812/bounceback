import { chromium } from '@playwright/test';
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
const ctx = await b.newContext({
  viewport: { width: 440, height: 956 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
await cdp.send('Profiler.start');
await page.goto('http://localhost:4173/' + (process.argv[2] ?? '?tour=off'));
await page.waitForFunction(() => window.__bb?.ready === true);
const { profile } = await cdp.send('Profiler.stop');
// self time per function
const self = new Map();
const dt = profile.timeDeltas;
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
profile.samples.forEach((id, i) => {
  const n = byId.get(id);
  const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`;
  self.set(k, (self.get(k) ?? 0) + (dt[i] ?? 0) / 1000);
});
console.log(
  [...self]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .map(([k, v]) => `${v.toFixed(0).padStart(6)} ms ${k}`)
    .join('\n'),
);
// inclusive by top-level-ish: compute total per node incl children
const parent = new Map();
for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const incl = new Map();
profile.samples.forEach((id, i) => {
  let cur = id;
  const seen = new Set();
  while (cur !== undefined) {
    const n = byId.get(cur);
    const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`;
    if (!seen.has(k)) {
      incl.set(k, (incl.get(k) ?? 0) + (dt[i] ?? 0) / 1000);
      seen.add(k);
    }
    cur = parent.get(cur);
  }
});
console.log('--- inclusive');
console.log(
  [...incl]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 40)
    .map(([k, v]) => `${v.toFixed(0).padStart(6)} ms ${k}`)
    .join('\n'),
);
const fcp = await page.evaluate(
  () => performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
);
console.log('fcp', fcp);
await b.close();
