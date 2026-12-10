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
