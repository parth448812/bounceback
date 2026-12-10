import { expect, test } from '@playwright/test';

test('E2E-20 the boot intro hands over to a usable Home', async ({ page }) => {
  await page.goto('/?tour=off', { waitUntil: 'commit' });
  await expect(page.locator('#boot-intro')).toHaveCount(1);
  await page.waitForFunction(() => window.__bb?.ready === true);
  // GDD §10.1a: about 1.5 s from first paint; CI runners get slack.
  await expect(page.locator('#boot-intro')).toHaveCount(0, { timeout: 5000 });
  expect(await page.evaluate(() => document.documentElement.dataset['intro'])).toBe('done');
  await expect(page.locator('.home .core-stage')).toBeVisible();
  await expect(page.locator('.home .home-title')).toBeVisible();
  await page.getByRole('button', { name: 'Endless' }).click();
  await expect(page.getByTestId('game')).toBeVisible();
});

test('E2E-21 without WebGL the boot intro gives way to a "couldn\'t start" screen', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    // A device or browser with WebGL turned off (QA-T2-08).
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...a) {
      if (id === 'webgl' || id === 'webgl2' || id === 'experimental-webgl') return null;
      return orig.call(this, id, ...a) as RenderingContext | null;
    } as typeof orig;
  });
  await page.goto('/?tour=off&intro=off');
  const card = page.getByTestId('boot-failure');
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toContainText("couldn't start");
  await expect(card).toContainText('WebGL');
  await expect(page.locator('#boot-intro')).toHaveCount(0);
  await Promise.all([
    page.waitForEvent('framenavigated'),
    card.getByRole('button', { name: 'Try again' }).click(),
  ]);
});
