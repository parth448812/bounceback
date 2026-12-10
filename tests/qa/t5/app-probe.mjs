// QA T5 app probe in headless Chromium (E2E build on :4173): heap/DOM/listener counts across
// screen transitions and Endless turns, using CDP. Usage: node app-probe.mjs <cycles> <turns>
import { chromium } from '@playwright/test';
const CYCLES = Number(process.argv[2] ?? 20);
const TURNS = Number(process.argv[3] ?? 0);
const b = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH,
  args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'],
});
const ctx = await b.newContext({
  viewport: { width: 440, height: 956 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`);
});
const cdp = await ctx.newCDPSession(page);
await cdp.send('Performance.enable');
const settled = () =>
  page.waitForFunction(() => document.documentElement.dataset.transitioning === undefined);
const btn = (name) => page.getByRole('button', { name, exact: true }).first();
async function sample(label) {
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  const extra = await page.evaluate(() => ({
    canvases: document.querySelectorAll('canvas').length,
    nodes: document.getElementsByTagName('*').length,
  }));
  return {
    label,
    heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(2),
    nodes: m.Nodes,
    listeners: m.JSEventListeners,
    docs: m.Documents,
    frames: m.Frames,
    ...extra,
  };
}
await page.goto('http://localhost:4173/?tour=off&intro=off');
await page.waitForFunction(() => window.__bb?.ready === true);
await settled();
const out = [await sample('start')];
let transitions = 0;
const go = async (name) => {
  await btn(name).click();
  await settled();
  transitions++;
};
for (let c = 1; c <= CYCLES; c++) {
  await go('Settings');
  await go('Back');
  await go('Shop');
  await go('Back');
  await go('Levels');
  await go('Back');
  await page.evaluate((s) => window.__bb.setSeed(s), c);
  await go('Endless');
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => window.__bb.fireAt(150));
    await page.evaluate(() => window.__bb.fastForward());
  }
  await btn('Pause').click();
  await settled();
  transitions++;
  await go('Back to menu');
  if (c % 5 === 0 || c === 1) out.push(await sample(`cycle ${c} (${transitions} transitions)`));
}
if (TURNS > 0) {
  await page.evaluate(() => window.__bb.setSeed(11));
  await go('Endless');
  let t = 0,
    runs = 1;
  while (t < TURNS) {
    const st = await page.evaluate(() => window.__bb.state());
    if (st.screen !== 'GAME' || st.phase !== 'AIMING') {
      // Run over: play again
      await settled();
      const again = page.getByRole('button', { name: 'Play again' });
      if (await again.count()) {
        await again.first().click();
        await settled();
        runs++;
        continue;
      }
      await page.waitForTimeout(200);
      continue;
    }
    await page.evaluate((a) => window.__bb.fireAt(a), 100 + ((t * 37) % 130));
    await page.evaluate(() => window.__bb.fastForward());
    t++;
    if (t % 100 === 0) out.push({ ...(await sample(`turn ${t}`)), runs });
  }
}
console.table(out);
console.log('errors', errors.slice(0, 20), errors.length);
await b.close();
