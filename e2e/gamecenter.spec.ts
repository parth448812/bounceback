import { expect, test } from '@playwright/test';
import { open, settled } from './support';

const gc = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const log = window.__bb?.gc;
    if (!log) throw new Error('no ?testgc log');
    return JSON.parse(JSON.stringify(log)) as typeof log;
  });

/** A fresh save gets the Daily reward card over Home (RULE-META-10): claim it out of the way. */
async function claimDaily(page: import('@playwright/test').Page): Promise<void> {
  const claim = page.getByRole('button', { name: /^Claim / });
  if (await claim.isVisible()) {
    await claim.click();
    await expect(page.getByTestId('daily-reward')).toHaveCount(0);
  }
}

test('E2E-27 ?testgc: signed in after Home shows, bonus toast, trophy and Settings rows open Game Center', async ({
  page,
}) => {
  await open(page, '?testgc');
  // Signed in once Home has painted: one sync and the one-time bonus.
  const trophy = page.getByRole('button', { name: 'Game Center leaderboards' });
  await expect(trophy).toBeVisible();
  await expect(page.getByText('Game Center connected · +50 coins')).toBeVisible();
  await expect.poll(async () => (await gc(page)).submitted.length).toBe(1);
  const first = await gc(page);
  expect(first.signIns).toBe(1);
  expect(first.reported).toHaveLength(1);

  await claimDaily(page);
  await trophy.click();
  expect((await gc(page)).shown).toEqual(['leaderboards']);

  await page.getByRole('button', { name: 'Settings' }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Achievements' }).click();
  await page.getByRole('button', { name: 'Signed in as Tester, Leaderboards' }).click();
  expect((await gc(page)).shown).toEqual(['leaderboards', 'achievements', 'leaderboards']);
});

test('E2E-27 without ?testgc no Game Center button or row shows', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Game Center leaderboards' })).toHaveCount(0);
  await claimDaily(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await settled(page);
  await expect(page.getByRole('region', { name: 'Game Center' })).toHaveCount(0);
});
