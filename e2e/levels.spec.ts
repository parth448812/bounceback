import { expect, test } from '@playwright/test';
import { fastForward, open, settled, state } from './support';

test('E2E-05 level 1: sink the Core → results with stars → level 2 unlocked', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Levels' }).click();
  await settled(page);
  await expect(page.getByTestId('level-map')).toBeVisible();
  await expect(page.getByTestId('level-2')).toBeDisabled();
  await page.getByTestId('level-1').click();
  await expect(page.getByTestId('game')).toBeVisible();
  await settled(page);
  await expect(page.getByTestId('turn')).toHaveText(/Level 1/);

  // Level 1 is an open shot: straight up (AIM_TABLE[164]) from the start sinks the Core.
  await page.evaluate(() => window.__bb?.fireAt(164));
  await fastForward(page);
  expect((await state(page)).phase).toBe('WON');
  await expect(page.getByTestId('level-results')).toBeVisible();
  await settled(page);
  await expect(page.getByTestId('stars')).toHaveAttribute('aria-label', '3 stars');

  await page.getByRole('button', { name: 'Map' }).click();
  await settled(page);
  await expect(page.getByTestId('level-2')).toBeEnabled();
  await expect(page.getByTestId('level-1')).toHaveAttribute('aria-label', 'Level 1, 3 stars');
});
