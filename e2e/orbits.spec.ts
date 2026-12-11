import { expect, test, type Page } from '@playwright/test';
import { open, settled } from './support';

/** The kick layer's resting angle (deg) on orbit `o` (GDD §10.1, UI-64). */
const kickDeg = (page: Page, o: number) =>
  page.evaluate((o) => {
    const el = document.querySelector<HTMLElement>(`.home .orbit.o${o + 1} > .orbit-kick`);
    return parseFloat(el?.style.rotate || '0');
  }, o);

/** Where orbit `o`'s band is on screen: the stage centre and that orbit's radius. */
async function band(page: Page, o: number) {
  const box = await page.locator('.home .core-stage').boundingBox();
  if (!box) throw new Error('no stage');
  const r = [0.46, 0.36, 0.26][o] ?? 0.46;
  return { cx: box.x + box.width / 2, cy: box.y + box.height / 2, r: r * box.width };
}

test('E2E-28 Home orbits: flick an orbit, tap a ball, and wear the equipped ball', async ({
  page,
}) => {
  await open(page);
  // A quick clockwise drag along the outer orbit's left side, away from the floating blocks.
  const { cx, cy, r } = await band(page, 0);
  const at = (turns: number) => ({
    x: cx + Math.sin(turns * 2 * Math.PI) * r,
    y: cy - Math.cos(turns * 2 * Math.PI) * r,
  });
  const before = await kickDeg(page, 0);
  const p0 = at(0.6);
  await page.mouse.move(p0.x, p0.y);
  await page.mouse.down();
  for (let k = 1; k <= 6; k++) {
    const p = at(0.6 + (0.2 * k) / 6);
    await page.mouse.move(p.x, p.y);
  }
  await page.mouse.up();
  expect(await kickDeg(page, 0)).toBeGreaterThan(before + 20);

  // Tap the innermost orbit's ball wherever it is now.
  const ball = page.locator('[data-orbit-ball="2-0"]');
  const bb = await ball.boundingBox();
  if (!bb) throw new Error('no ball');
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await expect(page.locator('.home .orbit-spark')).toHaveCount(1);

  // Equip Cherry, then Settings › Home orbits › My ball.
  await page.evaluate(() => window.__bb?.grantCoins(100));
  await page.getByRole('button', { name: /^Shop/ }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Buy Cherry for 50 coins' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await settled(page);
  await expect(page.locator('.core-orbits')).not.toHaveAttribute('data-look', 'ball');
  await page.getByRole('button', { name: 'Settings' }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Home orbits: Classic' }).click();
  await expect(page.getByRole('button', { name: 'Home orbits: My ball' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await settled(page);
  await expect(page.locator('.core-orbits')).toHaveAttribute('data-look', 'ball');
  await expect(page.locator('[data-orbit-ball="0-0"] .orbit-skin')).toHaveCSS(
    'background-color',
    'rgb(255, 77, 94)',
  );
  // And back to Classic.
  await page.getByRole('button', { name: 'Settings' }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Home orbits: My ball' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await settled(page);
  await expect(page.locator('.core-orbits')).not.toHaveAttribute('data-look', 'ball');
});
