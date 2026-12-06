import { expect, test } from '@playwright/test';
import { open } from './support';

const bodyBg = (page: import('@playwright/test').Page) =>
  page.evaluate(
    () =>
      getComputedStyle(document.body).backgroundImage +
      getComputedStyle(document.body).backgroundColor,
  );

test('E2E-12 Midnight by default; choosing Sage restyles the page and survives a reload', async ({
  page,
}) => {
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'midnight');
  const before = await bodyBg(page);

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Sage' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'sage');
  await expect(page.getByRole('radio', { name: 'Sage' })).toHaveAttribute('aria-checked', 'true');
  expect(await bodyBg(page)).not.toBe(before);

  // The save is debounced; give it time to flush, then reload.
  await page.waitForTimeout(800);
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'sage');
});
