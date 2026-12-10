// QA T5: what delays first paint? Compare FCP with JS off, DPR 1 vs 3, and a rAF heartbeat.
import { chromium } from '@playwright/test';
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
for (const [label, o] of [
  ['js off, dpr3', { javaScriptEnabled: false, deviceScaleFactor: 3 }],
  ['js on, dpr1', { deviceScaleFactor: 1 }],
  ['js on, dpr3', { deviceScaleFactor: 3 }],
]) {
  const ctx = await b.newContext({
    viewport: { width: 440, height: 956 },
    isMobile: true,
    hasTouch: true,
    ...o,
  });
  const page = await ctx.newPage();
  await page.goto('http://localhost:4173/?tour=off');
  await page.waitForTimeout(5000);
  const r = await page.evaluate(() => ({
    fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1),
    fp: Math.round(performance.getEntriesByName('first-paint')[0]?.startTime ?? -1),
    lt: performance
      .getEntriesByType('resource')
      .map((e) => `${e.name.split('/').pop()}:${Math.round(e.responseEnd)}`)
      .join(' '),
  }));
  console.log(label, JSON.stringify(r));
  await ctx.close();
}
await b.close();
