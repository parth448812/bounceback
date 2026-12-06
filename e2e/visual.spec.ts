import { expect, test, type Page } from '@playwright/test';
import { open, settled, startEndless } from './support';

// E2E-07 (Test Plan §4.22): visual baselines in a dark (Midnight) and a light (Sand) theme.
// Reduced motion is on so nothing moves between frames (CSS loops stop, the guide stands still);
// the Settings version line is masked so a release bump doesn't break the baseline.
// Baselines are per browser and OS; the committed ones come from the Ubuntu CI runner
// (e2e/visual.spec.ts-snapshots/), refreshed with `pnpm e2e:update-visual` there (CI/CD §3).

const THEMES = [
  ['dark', 'Midnight'],
  ['light', 'Sand'],
] as const;

async function prepare(page: Page, theme: string): Promise<void> {
  await open(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await settled(page);
  await page.getByRole('radio', { name: theme }).click();
  const rm = page.getByRole('switch', { name: 'Reduced motion' });
  if ((await rm.getAttribute('aria-checked')) !== 'true') await rm.click();
  await page.getByRole('button', { name: 'Back' }).click();
  await settled(page);
}

const shot = (page: Page, name: string, mask: string[] = []) =>
  expect(page).toHaveScreenshot(`${name}.png`, {
    animations: 'disabled',
    caret: 'hide',
    mask: mask.map((m) => page.locator(m)),
    maxDiffPixelRatio: 0.01,
  });

for (const [tone, theme] of THEMES) {
  test(`E2E-07 visual baselines (${tone}): Home, Map, Game, Results, Shop, Settings`, async ({
    page,
  }) => {
    await prepare(page, theme);
    await shot(page, `home-${tone}`);

    await page.getByRole('button', { name: 'Settings' }).click();
    await settled(page);
    await shot(page, `settings-${tone}`, ['.version']);
    await page.getByRole('button', { name: 'Back' }).click();
    await settled(page);

    await page.getByRole('button', { name: 'Shop' }).click();
    await settled(page);
    await shot(page, `shop-${tone}`);
    await page.getByRole('button', { name: 'Back' }).click();
    await settled(page);

    // Game: a tentative Bumper and the aim guide on a seeded board.
    await startEndless(page, 5);
    await page.evaluate(() => window.__bb?.place({ type: 'bumper', at: { row: 5, col: 1 } }));
    await expect
      .poll(async () => (await page.evaluate(() => window.__bb?.state()))?.guide)
      .not.toBeNull();
    await shot(page, `game-${tone}`);
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('button', { name: 'Back to menu' }).click();
    await settled(page);

    await page.getByRole('button', { name: 'Levels' }).click();
    await settled(page);
    await shot(page, `map-${tone}`);
    await page.getByTestId('level-1').click();
    await expect(page.getByTestId('game')).toBeVisible();
    await page.evaluate(() => window.__bb?.fireAt(164));
    await page.evaluate(() => window.__bb?.fastForward());
    await expect(page.getByTestId('level-results')).toBeVisible();
    await settled(page);
    await shot(page, `results-${tone}`);
  });
}
