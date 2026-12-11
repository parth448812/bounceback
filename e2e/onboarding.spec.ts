import { expect, test } from '@playwright/test';
import { cellCenter, center, claimDaily, open, settled, state, touchDrag } from './support';

test('E2E-16 first-time tours: Home tour once, then the game coach follows a real drag', async ({
  page,
}) => {
  await open(page, '', { tour: true });
  const tour = page.getByRole('dialog');
  await expect(tour).toBeVisible();
  await expect(page.getByLabel('Step 1 of 4')).toBeVisible();
  await expect(tour).toContainText(/Core/);
  for (let i = 2; i <= 4; i++) {
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByLabel(`Step ${i} of 4`)).toBeVisible();
  }
  await page.getByRole('button', { name: "Let's play" }).click();
  // The Daily reward card waits for the tour, then shows once (RULE-META-10).
  await expect(page.getByRole('dialog', { name: /^Daily reward, day 1 of 7/ })).toBeVisible();
  await claimDaily(page);
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.reload();
  await page.waitForFunction(() => window.__bb?.ready === true);
  await settled(page);
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.evaluate(() => {
    window.__bb?.setSeed(5);
  });
  await page.getByRole('button', { name: 'Endless' }).click();
  await settled(page);
  const coach = page.getByRole('dialog');
  await expect(coach).toContainText(/Drag your piece/);
  await touchDrag(page, await center(page, 'tray-active'), await cellCenter(page, 5, 1));
  expect((await state(page)).tentative).not.toBeNull();
  await expect(coach).toContainText(/aim/i);
  await page.getByRole('button', { name: 'Skip tour' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  // Skipping didn't fire a shot.
  expect((await state(page)).phase).toBe('AIMING');

  await page.reload();
  await page.waitForFunction(() => window.__bb?.ready === true);
  await settled(page);
  await page.getByRole('button', { name: 'Resume run' }).click();
  await settled(page);
  await expect(page.getByTestId('game')).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('E2E-17 a held button visibly sinks and springs back on release', async ({ page }) => {
  await open(page);
  const btn = page.getByRole('button', { name: 'Settings' });
  const box = await btn.boundingBox();
  if (!box) throw new Error('no Settings button');
  const scale = () => btn.evaluate((el) => getComputedStyle(el).scale);
  expect(['none', '1']).toContain(await scale());
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(async () => Number((await scale()).split(' ')[0])).toBeLessThan(1);
  // Move off before releasing so the press doesn't open Settings.
  await page.mouse.move(5, 5);
  await page.mouse.up();
  await expect.poll(scale).toMatch(/^(none|1)$/);
});

test('E2E-18 the Settings button never overlaps the Home title', async ({ page }) => {
  for (const [width, height] of [
    [375, 667],
    [390, 844],
    [440, 956],
  ] as const) {
    await page.setViewportSize({ width, height });
    await open(page);
    // Measure after the title's drop-in animation.
    await page
      .locator('.home-title')
      .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const gear = await page.getByRole('button', { name: 'Settings' }).boundingBox();
    const title = await page.locator('.home-title').boundingBox();
    if (!gear || !title) throw new Error('missing Settings or title');
    expect(gear.y + gear.height, `${width}×${height}`).toBeLessThanOrEqual(title.y);
  }
});
