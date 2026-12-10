import { expect, test, type Page } from '@playwright/test';
import { open, settled, startEndless } from './support';

// QA batch 11 (docs/10-QA-REPORT.md): idle menus, the PRF-04 board, iPad and iPhone SE spacing.

type Box = { x: number; y: number; width: number; height: number };

async function box(page: Page, selector: string): Promise<Box> {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} not visible`);
  return b;
}

/** requestAnimationFrame callbacks the page asks for during one second. */
async function rafPerSecond(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((done) => {
        const w = window as unknown as { __rafCount?: number };
        const start = w.__rafCount ?? 0;
        setTimeout(() => {
          done((w.__rafCount ?? 0) - start);
        }, 1000);
      }),
  );
}

test('E2E-23 nothing renders on idle menus: no animation frames on Home or Pause (NFR-06)', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __rafCount: number };
    w.__rafCount = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => {
      w.__rafCount++;
      return raf(cb);
    };
  });
  // Reduced motion: Home's CSS loops run on the compositor anyway; this checks script frames.
  await open(page);
  await page.waitForTimeout(500);
  expect(await rafPerSecond(page)).toBeLessThanOrEqual(2);
  await startEndless(page, 5);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByTestId('pause')).toBeVisible();
  await settled(page);
  await page.waitForTimeout(500);
  expect(await rafPerSecond(page)).toBeLessThanOrEqual(2);
});

test('E2E-24 `?board=prf04` offers the 300-ball PRF-04 board; PRF-01 tick timing in this engine', async ({
  page,
}, info) => {
  await open(page, '?board=prf04');
  await page.getByRole('button', { name: 'Resume run' }).click();
  await expect(page.getByTestId('game')).toBeVisible();
  await expect(page.getByTestId('hud-balls')).toHaveText(/\b300\s*balls$/);
  // QA-T5-06: the same PRF-01 workload as tools/perf.ts, timed in this browser's JS engine
  // (WebKit = JavaScriptCore, as on iPhone). Logged for docs/perf-log.md; the budget is loose
  // because CI's WebKitGTK is not iOS: 4× PRF-01's 0.6 ms.
  const ms = await page.evaluate(() => window.__bb?.perfTickMs() ?? Number.NaN);
  info.annotations.push({ type: 'PRF-01 tick median (ms)', description: ms.toFixed(4) });
  console.log(`PRF-01 tick median in ${info.project.name}: ${ms.toFixed(4)} ms`);
  expect(ms).toBeGreaterThan(0);
  expect(ms).toBeLessThanOrEqual(2.4);
});

test('E2E-25 iPad landscape menus use the width: two-column Settings, at least 4 Shop columns', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await open(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await settled(page);
  const feel = await box(page, '[aria-label="Game feel"]');
  const theme = await box(page, 'section[aria-label="Theme"]');
  expect(theme.x, 'Theme sits beside Game feel').toBeGreaterThan(feel.x + feel.width);
  await page.getByRole('button', { name: 'Back' }).last().click();
  await settled(page);
  await page.getByRole('button', { name: /^Shop/ }).click();
  await settled(page);
  // Layout rows (offsetTop ignores the items' pop-in rise).
  const tops = await page
    .locator('.shop-grid > *')
    .evaluateAll((els) => els.map((e) => (e as HTMLElement).offsetTop));
  const first = tops[0];
  expect(tops.filter((t) => t === first).length).toBeGreaterThanOrEqual(4);
});

test('E2E-25 iPhone SE Home: the hint clears the orbit and the stats keep 16 pt from the bottom', async ({
  page,
}) => {
  const vp = { width: 375, height: 667 };
  await page.setViewportSize(vp);
  await open(page);
  const stage = await box(page, '.core-stage');
  const hint = await box(page, '.core-hint');
  expect(hint.y, 'hint below the orbit').toBeGreaterThanOrEqual(stage.y + stage.height);
  const stats = await box(page, '[data-testid="home-stats"]');
  expect(vp.height - (stats.y + stats.height)).toBeGreaterThanOrEqual(16);
  // The Shop tile's subtitle stays on one line.
  const sub = page.locator('.shop-tile .tile-text small');
  const h = await sub.evaluate((el) => el.getBoundingClientRect().height);
  const line = await sub.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight) || 16);
  expect(h).toBeLessThan(line * 1.6);
});
