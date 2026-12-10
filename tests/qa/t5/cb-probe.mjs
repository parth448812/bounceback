// QA T5: main-thread cost per frame (rAF callback durations), which SwiftShader raster doesn't
// dominate, for a fresh board vs late snapshots, at CPU throttle rates.
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
const out = [];
for (const at of (process.env.SNAPS ?? 'fresh,150,300').split(','))
  for (const rate of (process.env.RATES ?? '1,4').split(',').map(Number)) {
    const ctx = await b.newContext({
      viewport: { width: 440, height: 956 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
    });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.__cb = [];
      window.requestAnimationFrame = (fn) =>
        raf((t) => {
          const s = performance.now();
          fn(t);
          if (window.__rec) window.__cb.push(performance.now() - s);
        });
    });
    await page.goto('http://localhost:4173/?tour=off&intro=off');
    await page.waitForFunction(() => window.__bb?.ready === true);
    await page.waitForTimeout(300);
    if (at !== 'fresh') {
      const snap = JSON.parse(
        readFileSync(new URL(`out/snap-${at}.json`, import.meta.url), 'utf8'),
      );
      await page.evaluate((sn) => {
        const s = JSON.parse(localStorage.getItem('bb.save'));
        s.activeRun = sn;
        localStorage.setItem('bb.save', JSON.stringify(s));
      }, snap);
      await page.reload();
      await page.waitForFunction(() => window.__bb?.ready === true);
      await page.waitForFunction(
        () => document.documentElement.dataset.transitioning === undefined,
      );
      await page
        .getByRole('button', { name: /Resume/ })
        .first()
        .click();
    } else await page.getByRole('button', { name: 'Endless', exact: true }).click();
    await page.waitForFunction(() => document.documentElement.dataset.transitioning === undefined);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const r = await page.evaluate(async () => {
      window.__bb.fireAt(150);
      window.__rec = true;
      const t0 = performance.now();
      await new Promise((done) => {
        const f = () => {
          if (performance.now() - t0 < 6000 && window.__bb.state().phase === 'RESOLVING')
            setTimeout(f, 100);
          else done();
        };
        f();
      });
      window.__rec = false;
      const d = window.__cb.slice(2);
      const s = [...d].sort((a, b) => a - b);
      const q = (p) => +(s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? -1).toFixed(1);
      return {
        cbs: d.length,
        avg: +(d.reduce((a, b) => a + b, 0) / d.length).toFixed(1),
        p50: q(0.5),
        p95: q(0.95),
        max: q(1),
      };
    });
    out.push({ at, rate, ...r });
    await ctx.close();
  }
console.table(out);
await b.close();
