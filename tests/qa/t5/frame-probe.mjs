// QA T5: startup timing and in-game frame times under CPU throttling (headless Chromium, E2E build).
import { chromium } from '@playwright/test';
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
const rates = (process.env.RATES ?? '1,4,6').split(',').map(Number);
const res = [];
async function fresh(rate) {
  const ctx = await b.newContext({
    viewport: { width: 440, height: 956 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await page.addInitScript(() => {
    window.__lt = [];
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) window.__lt.push(e.duration);
    }).observe({ type: 'longtask', buffered: true });
  });
  return { ctx, page };
}
for (const rate of rates) {
  // Startup with the boot intro on (what players see).
  {
    const { ctx, page } = await fresh(rate);
    const t0 = Date.now();
    await page.goto('http://localhost:4173/?tour=off');
    await page.waitForFunction(() => window.__bb?.ready === true, null, { timeout: 60000 });
    const ready = Date.now() - t0;
    await page.waitForFunction(() => !document.getElementById('boot-intro'), null, {
      timeout: 60000,
    });
    const introGone = Date.now() - t0;
    const nav = await page.evaluate(() => {
      const n = performance.getEntriesByType('navigation')[0];
      const fcp = performance.getEntriesByName('first-contentful-paint')[0];
      return {
        dcl: Math.round(n.domContentLoadedEventEnd),
        load: Math.round(n.loadEventEnd),
        fcp: Math.round(fcp?.startTime ?? -1),
        longTasks: window.__lt.map(Math.round),
      };
    });
    res.push({
      rate,
      kind: 'startup',
      readyMs: ready,
      homeInteractiveMs: introGone,
      ...nav,
      longTasks: nav.longTasks.join(','),
    });
    await ctx.close();
  }
  // Frame times during a live turn after 25 fast-forwarded turns.
  {
    const { ctx, page } = await fresh(1);
    await page.goto('http://localhost:4173/?tour=off&intro=off');
    await page.waitForFunction(() => window.__bb?.ready === true);
    await page.evaluate(() => window.__bb.setSeed(5));
    await page.getByRole('button', { name: 'Endless', exact: true }).click();
    await page.waitForFunction(() => document.documentElement.dataset.transitioning === undefined);
    let turns = 0;
    for (; turns < 25; turns++) {
      const st = await page.evaluate(() => window.__bb.state());
      if (st.phase !== 'AIMING') break;
      await page.evaluate((a) => window.__bb.fireAt(a), 120 + ((turns * 29) % 100));
      await page.evaluate(() => window.__bb.fastForward());
    }
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const st = await page.evaluate(() => window.__bb.state());
    const r = await page.evaluate(async () => {
      window.__lt.length = 0;
      const d = [];
      let last = performance.now();
      const okFire = window.__bb.fireAt(140);
      const ph0 = window.__bb.state().phase;
      await new Promise((done) => {
        const f = (t) => {
          d.push(t - last);
          last = t;
          if (d.length < 400 && window.__bb.state().phase === 'RESOLVING') requestAnimationFrame(f);
          else done();
        };
        requestAnimationFrame(f);
      });
      d.shift();
      if (d.length === 0) return { okFire, ph0 };
      const s = [...d].sort((a, b) => a - b);
      const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
      return {
        frames: d.length,
        avg: +(d.reduce((a, b) => a + b, 0) / d.length).toFixed(1),
        p50: +q(0.5).toFixed(1),
        p95: +q(0.95).toFixed(1),
        max: +s[s.length - 1].toFixed(1),
        over33: d.filter((x) => x > 33.4).length,
        longTasks: window.__lt.length,
      };
    });
    res.push({ rate, kind: `live turn ${st.turn}`, ...r });
    await ctx.close();
  }
}
console.log(JSON.stringify(res, null, 1));
await b.close();
