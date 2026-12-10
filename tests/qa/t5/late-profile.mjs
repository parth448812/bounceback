// QA T5: CPU profile of a live late-game turn (snapshot AT, default 150) to split JS vs native/GPU time.
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
const at = process.env.AT ?? '150';
const dpr = Number(process.env.DPR ?? 3);
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
const snap =
  at === 'fresh'
    ? null
    : JSON.parse(readFileSync(new URL(`out/snap-${at}.json`, import.meta.url), 'utf8'));
const ctx = await b.newContext({
  viewport: { width: 440, height: 956 },
  deviceScaleFactor: dpr,
  isMobile: true,
  hasTouch: true,
});
const page = await ctx.newPage();
await page.goto('http://localhost:4173/?tour=off&intro=off');
await page.waitForFunction(() => window.__bb?.ready === true);
await page.waitForTimeout(300);
if (at !== 'fresh') {
  await page.evaluate((sn) => {
    const s = JSON.parse(localStorage.getItem('bb.save'));
    s.activeRun = sn;
    localStorage.setItem('bb.save', JSON.stringify(s));
  }, snap);
  await page.reload();
  await page.waitForFunction(() => window.__bb?.ready === true);
  await page.waitForFunction(() => document.documentElement.dataset.transitioning === undefined);
  await page
    .getByRole('button', { name: /Resume/ })
    .first()
    .click();
} else {
  await page.getByRole('button', { name: 'Endless', exact: true }).click();
}
await page.waitForFunction(() => document.documentElement.dataset.transitioning === undefined);
const cdp = await ctx.newCDPSession(page);
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
await cdp.send('Profiler.start');
const fr = await page.evaluate(async () => {
  window.__bb.fireAt(150);
  const d = [];
  let last = performance.now();
  const t0 = last;
  await new Promise((done) => {
    const f = (t) => {
      d.push(t - last);
      last = t;
      if (t - t0 < 4000 && window.__bb.state().phase === 'RESOLVING') requestAnimationFrame(f);
      else done();
    };
    requestAnimationFrame(f);
  });
  d.shift();
  return {
    frames: d.length,
    avg: d.reduce((a, b) => a + b, 0) / d.length,
    balls: window.__bb.state(),
  };
});
const { profile } = await cdp.send('Profiler.stop');
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const parent = new Map();
for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const key = (n) =>
  `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`;
const self = new Map(),
  incl = new Map();
let total = 0;
profile.samples.forEach((id, i) => {
  const dt = (profile.timeDeltas[i] ?? 0) / 1000;
  total += dt;
  self.set(key(byId.get(id)), (self.get(key(byId.get(id))) ?? 0) + dt);
  let cur = id;
  const seen = new Set();
  while (cur !== undefined) {
    const k = key(byId.get(cur));
    if (!seen.has(k)) {
      incl.set(k, (incl.get(k) ?? 0) + dt);
      seen.add(k);
    }
    cur = parent.get(cur);
  }
});
console.log(
  `at=${at} dpr=${dpr} frames=${fr.frames} avg=${fr.avg.toFixed(1)}ms total=${total.toFixed(0)}ms`,
);
console.log(
  [...self]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 18)
    .map(([k, v]) => `${v.toFixed(0).padStart(6)} self ${k}`)
    .join('\n'),
);
console.log(
  [...incl]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 30)
    .map(([k, v]) => `${v.toFixed(0).padStart(6)} incl ${k}`)
    .join('\n'),
);
await b.close();
