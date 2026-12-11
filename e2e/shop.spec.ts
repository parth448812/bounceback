import { expect, test } from '@playwright/test';
import { DAILY_DAY1, open, settled } from './support';

async function grant(page: import('@playwright/test').Page, coins: number): Promise<void> {
  await page.evaluate((n) => {
    window.__bb?.grantCoins(n);
  }, coins);
}

const coinsChip = (page: import('@playwright/test').Page) => page.getByTestId('shop-coins');

test('E2E-14 buy a ball skin and a shop theme; both stay equipped after a reload', async ({
  page,
}) => {
  await open(page);
  // On top of the 100 a new save starts with (RULE-META-07) and the day-1 Daily reward.
  await grant(page, 400 - DAILY_DAY1);
  await page.getByRole('button', { name: 'Shop' }).click();
  await settled(page);
  await expect(coinsChip(page)).toContainText('500');

  await page.getByRole('button', { name: 'Buy Cherry for 50 coins' }).click();
  await expect(page.getByRole('button', { name: 'Cherry equipped' })).toBeVisible();
  await expect(coinsChip(page)).toContainText('450');

  await page.getByRole('tab', { name: 'Themes' }).click();
  await page.getByRole('button', { name: 'Buy Ember for 300 coins' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ember');
  await expect(coinsChip(page)).toContainText('150');

  // Purchases are written at once.
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ember');
  await page.getByRole('button', { name: 'Shop' }).click();
  await settled(page);
  await expect(page.getByRole('button', { name: 'Cherry equipped' })).toBeVisible();
  await expect(coinsChip(page)).toContainText('150');
});

test('E2E-15 export, reset (two confirmations), then import restores items but keeps the coins', async ({
  page,
}) => {
  await open(page);
  await grant(page, 123);
  await page.getByRole('button', { name: 'Shop' }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Buy Cherry for 50 coins' }).click();
  await expect(page.getByRole('button', { name: 'Cherry equipped' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Export save' }).click();
  const code = await page.getByRole('textbox', { name: 'Save code' }).inputValue();
  expect(code).toMatch(/^BB1\./);
  await page.getByRole('button', { name: 'Back' }).click();

  await page.getByRole('button', { name: 'Reset progress' }).click();
  await page.getByRole('button', { name: 'Yes, reset' }).click();
  await page.getByRole('button', { name: 'Erase everything' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await settled(page);
  // A fresh save holds the starting 100 coins (RULE-META-07), shown on the Shop tile. The daily
  // streak survives a reset, so today's reward isn't offered again.
  await expect(page.locator('.shop-tile .tile-badge')).toHaveText('100');
  await expect(page.getByTestId('daily-reward')).toHaveCount(0);

  await page.getByRole('button', { name: 'Settings' }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Import save' }).click();
  await page.getByRole('textbox', { name: 'Paste a save code' }).fill(code);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Save imported' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await settled(page);
  // A code never moves coins (RULE-META-17): the device keeps its 100; the ball comes back.
  await expect(page.locator('.shop-tile .tile-badge')).toHaveText('100');
  await page.getByRole('button', { name: 'Shop' }).click();
  await settled(page);
  await expect(page.getByRole('button', { name: 'Cherry equipped' })).toBeVisible();
});

test('UI-07 tap targets on Home, Shop and Settings are at least 44×44', async ({ page }) => {
  await open(page);
  const check = async (where: string) => {
    // Entry animations scale cards in; measure once the finite ones are done.
    await page.waitForFunction(() =>
      document
        .getAnimations()
        .every(
          (an) => an.playState !== 'running' || an.effect?.getTiming().iterations === Infinity,
        ),
    );
    const small = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('.ui button:not([disabled])'))
        .filter((b) => b.offsetParent !== null)
        .map((b) => ({
          name: b.getAttribute('aria-label') ?? b.textContent,
          r: b.getBoundingClientRect(),
        }))
        .filter(({ r }) => r.width < 44 || r.height < 44)
        .map(({ name, r }) => `${name} ${Math.round(r.width)}×${Math.round(r.height)}`),
    );
    expect(small, where).toEqual([]);
  };
  await check('home');
  await page.getByRole('button', { name: 'Shop' }).click();
  await settled(page);
  await check('shop');
  await page.getByRole('button', { name: 'Back' }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await settled(page);
  await check('settings');
});
