import { expect, test, type Page } from '@playwright/test';
import { open, settled, startEndless, state } from './support';

// E2E-22 (QA batch 6, GDD §10.1): a double tap that opens the game doesn't fire turn 1, one
// Enter press on Run over doesn't buy a Continue, and keys typed in the Import field stay there.

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true });

async function doubleTap(page: Page, name: string): Promise<void> {
  const box = await page.getByRole('button', { name, exact: true }).boundingBox();
  if (!box) throw new Error(`no ${name}`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(120);
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(400);
}

async function loseRun(page: Page): Promise<void> {
  for (let i = 0; i < 400; i++) {
    const s = await state(page);
    if (s.screen !== 'GAME') break;
    await page.evaluate(
      (k) => {
        window.__bb?.fireAt(k);
        window.__bb?.fastForward();
      },
      90 + ((i * 37) % 180),
    );
  }
  await expect(page.getByTestId('results')).toBeVisible();
  await settled(page);
}

test('E2E-22 a double tap on the Core or Play again opens the game without firing', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    const w = window as unknown as { __log: unknown[] };
    w.__log = [];
    for (const type of ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend'])
      window.addEventListener(
        type,
        (e) => {
          w.__log.push([
            type,
            Math.round(e.timeStamp),
            Math.round(performance.now()),
            window.__bb?.state().screen,
          ]);
        },
        true,
      );
  });
  await doubleTap(page, 'Endless');
  console.log(
    'DBG',
    JSON.stringify(await page.evaluate(() => (window as unknown as { __log: unknown[] }).__log)),
  );
  let s = await state(page);
  expect([s.screen, s.phase, s.turn]).toEqual(['GAME', 'AIMING', 1]);
  await loseRun(page);
  await doubleTap(page, 'Play again');
  s = await state(page);
  expect([s.screen, s.phase, s.turn]).toEqual(['GAME', 'AIMING', 1]);
});

test('E2E-22 one Enter press on Run over plays again and never spends coins on Continue', async ({
  page,
}) => {
  await open(page);
  await startEndless(page, 5);
  await loseRun(page);
  await expect(page.getByTestId('continue-offer')).toBeVisible();
  const before = await page.getByTestId('wallet').textContent();
  await expect(page.getByRole('button', { name: 'Play again' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('game')).toBeVisible();
  const s = await state(page);
  expect([s.phase, s.turn]).toEqual(['AIMING', 1]);
  // The wallet is unchanged: the new run's Run over shows the same balance.
  const coins = (before ?? '').replace(/\D/g, '');
  await page.getByRole('button', { name: 'Pause' }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Back to menu' }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Shop' }).click();
  await expect(page.getByTestId('shop-coins')).toHaveAttribute('aria-label', `${coins} coins`);
});

test('E2E-22 Backspace, Space and arrows edit the Import save field instead of navigating', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Import save' }).click();
  await settled(page);
  const box = page.getByRole('textbox', { name: 'Paste a save code' });
  await box.click();
  await page.keyboard.type('abc def');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Backspace');
  await expect(page.getByTestId('settings')).toBeVisible();
  await expect(box).toHaveValue('abcde');
});
