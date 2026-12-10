// QA T5: frame times on a late Endless board (snapshot injected as the saved run), throttled CPU.
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
const snaps = (process.env.SNAPS ?? '150,300').split(',');
const rates = (process.env.RATES ?? '1,4,6').split(',').map(Number);
const out = [];
for (const at of snaps)
  for (const rate of rates) {
    const snap = JSON.parse(readFileSync(new URL(`out/snap-${at}.json`, import.meta.url), 'utf8'));
    const ctx = await b.newContext({
      viewport: { width: 440, height: 956 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto('http://localhost:4173/?tour=off&intro=off');
    await page.waitForFunction(() => window.__bb?.ready === true);
    await page.waitForTimeout(500);
    await page.evaluate((sn) => {
      const k = 'bb.save';
      const s = JSON.parse(localStorage.getItem(k));
      s.activeRun = sn;
      localStorage.setItem(k, JSON.stringify(s));
    }, snap);
    await page.reload();
    await page.waitForFunction(() => window.__bb?.ready === true);
    await page.waitForFunction(() => document.documentElement.dataset.transitioning === undefined);
    const resume = page.getByRole('button', { name: /Resume/ });
    if (!(await resume.count())) {
      out.push({ at, rate, error: 'no resume button', errs });
      await ctx.close();
      continue;
    }
    await resume.first().click();
    await page.waitForFunction(() => document.documentElement.dataset.transitioning === undefined);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const r = await page.evaluate(async () => {
      const st0 = window.__bb.state();
      const okFire = window.__bb.fireAt(150);
      const d = [];
      let last = performance.now();
      const t0 = last;
      await new Promise((done) => {
        const f = (t) => {
          d.push(t - last);
          last = t;
          if (t - t0 < 8000 && window.__bb.state().phase === 'RESOLVING') requestAnimationFrame(f);
          else done();
        };
        requestAnimationFrame(f);
      });
      d.shift();
      const s = [...d].sort((a, b) => a - b);
      const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? -1;
      return {
        turn: st0.turn,
        okFire,
        frames: d.length,
        avg: +(d.reduce((a, b) => a + b, 0) / Math.max(1, d.length)).toFixed(1),
        p50: +q(0.5).toFixed(1),
        p95: +q(0.95).toFixed(1),
        max: +q(1).toFixed(1),
        over50: d.filter((x) => x > 50).length,
      };
    });
    out.push({ at, rate, ...r, errs: errs.length });
    await ctx.close();
  }
console.table(out);
await b.close();
