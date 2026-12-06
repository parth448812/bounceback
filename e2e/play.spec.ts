import { expect, test } from '@playwright/test';
import {
  cellCenter,
  center,
  fastForward,
  open,
  settled,
  startEndless,
  state,
  touchDrag,
} from './support';

// Seeds whose first queued piece is known (M2 bag: 1 Bumper + 2 Mirrors per refill).
const BUMPER_FIRST = 5;
const MIRROR_FIRST = 1;

test('E2E-02 touch: drag a Bumper onto the board, drag-aim, release → turn 2, Bumper one row lower', async ({
  page,
}) => {
  await open(page);
  await startEndless(page, BUMPER_FIRST);
  expect((await state(page)).queue[0]).toBe('bumper');

  await touchDrag(page, await center(page, 'tray-active'), await cellCenter(page, 5, 1));
  let s = await state(page);
  expect(s.tentative).toEqual({ type: 'bumper', at: { row: 5, col: 1 } });

  // Drag-aim from mid-board up and to the right, then release to fire.
  await touchDrag(page, await cellCenter(page, 7, 3), await cellCenter(page, 3, 5));
  s = await state(page);
  expect(s.phase).toBe('RESOLVING');
  await fastForward(page);
  s = await state(page);
  expect(s.turn).toBe(2);
  expect(s.pieces).toContainEqual({ type: 'bumper', row: 6, col: 1 });
  await expect(page.getByTestId('turn')).toHaveText(/Turn 2/);
});

test('E2E-03 Recall appears after ~2 s of resolving and ends the turn', async ({ page }) => {
  await open(page);
  await startEndless(page, MIRROR_FIRST);
  const t0 = Date.now();
  // A shallow 8° shot zig-zags between the walls for many seconds.
  await page.evaluate(() => window.__bb?.fireAt(0));
  const recall = page.getByRole('button', { name: 'Recall' });
  await expect(page.getByRole('button', { name: 'Fast-forward' })).toBeVisible();
  await expect(recall).toBeHidden();
  await expect(recall).toBeVisible({ timeout: 6000 });
  expect(Date.now() - t0).toBeGreaterThanOrEqual(1500);
  expect((await state(page)).turnTick).toBeGreaterThanOrEqual(240);
  await recall.click();
  await expect(page.getByTestId('turn')).toHaveText(/Turn 2/);
  expect((await state(page)).phase).toBe('AIMING');
});

test('E2E-04 mid-run reload → Resume → state hash equals the pre-reload snapshot', async ({
  page,
}) => {
  await open(page);
  await startEndless(page, 11);
  await page.evaluate(() => window.__bb?.fireAt(120));
  await fastForward(page);
  const before = await state(page);
  expect(before.turn).toBe(2);
  expect(before.savedHash).toBe(before.hash);

  await page.reload();
  await page.waitForFunction(() => window.__bb?.ready === true);
  const resume = page.getByRole('button', { name: 'Resume run' });
  await expect(resume).toBeVisible();
  await resume.click();
  await expect(page.getByTestId('game')).toBeVisible();
  const after = await state(page);
  expect(after.hash).toBe(before.hash);
  expect(after.turn).toBe(2);
});

test('E2E-06 a session makes zero network requests after the initial load', async ({ page }) => {
  await open(page);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await startEndless(page, 3);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => window.__bb?.fireAt(150));
    await fastForward(page);
  }
  expect((await state(page)).turn).toBe(4);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: 'Sound' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Back to menu' }).click();
  await expect(page.getByTestId('home')).toBeVisible();
  await settled(page);
  await page.getByRole('button', { name: 'Levels' }).click();
  await settled(page);
  await page
    .getByRole('button', { name: /^Level 1\b/ })
    .first()
    .click();
  await expect(page.getByTestId('game')).toBeVisible();
  await settled(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Back to menu' }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Shop' }).click();
  await settled(page);
  await page.getByRole('tab', { name: 'Themes' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await settled(page);
  await page.getByRole('button', { name: 'Privacy' }).click();
  await expect(page.getByRole('heading', { name: 'Privacy' })).toBeVisible();
  expect(requests).toEqual([]);
});

test('E2E-10 take-back: drag a placed piece to the tray → back in the queue, guide updates', async ({
  page,
}) => {
  await open(page);
  await startEndless(page, BUMPER_FIRST);
  const queue = (await state(page)).queue;
  const guideBefore = (await state(page)).guide;

  // A bumper right in the straight-up path shortens the guide.
  await touchDrag(page, await center(page, 'tray-active'), await cellCenter(page, 4, 4));
  const placed = await state(page);
  expect(placed.tentative).toEqual({ type: 'bumper', at: { row: 4, col: 4 } });
  expect(placed.guide).not.toEqual(guideBefore);

  await touchDrag(page, await cellCenter(page, 4, 4), await center(page, 'tray-active'));
  const back = await state(page);
  expect(back.tentative).toBeNull();
  expect(back.queue).toEqual(queue);
  expect(back.guide).toEqual(guideBefore);
  expect(back.phase).toBe('AIMING');
});

test('E2E-11 keyboard only: Endless, place a Mirror, aim, fire, pause via Escape, resume', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => window.__bb?.setSeed(1));
  const kb = page.keyboard;
  // Home focuses its first control; Endless is first without a saved run.
  await kb.press('Enter');
  await expect(page.getByTestId('game')).toBeVisible();
  expect((await state(page)).queue[0]).toBe('mirror');

  await kb.press('ArrowUp'); // place mode
  expect((await state(page)).placing).toBe('PLACING');
  await kb.press('ArrowLeft');
  await kb.press('ArrowUp');
  await kb.press('Enter'); // place
  let s = await state(page);
  expect(s.tentative).toEqual({ type: 'mirror', at: { row: 7, col: 3 }, dir: '/' });
  expect(s.placing).toBe('IDLE');

  await kb.press('ArrowRight');
  await kb.press('ArrowRight');
  await kb.press('Enter'); // fire
  s = await state(page);
  expect(s.phase).toBe('RESOLVING');
  expect(s.queue[0]).not.toBeUndefined();

  await kb.press('Escape');
  await expect(page.getByTestId('pause')).toBeVisible();
  await kb.press('Enter'); // Resume is focused first
  await expect(page.getByTestId('pause')).toBeHidden();
  await fastForward(page);
  s = await state(page);
  expect(s.turn).toBe(2);
  expect(s.pieces.some((p) => p.type === 'mirror')).toBe(true);
});
