import type {} from '../src/app/testHooks.types';
import { expect, type Page } from '@playwright/test';

export type Pt = { x: number; y: number };

/**
 * Load the E2E build and wait for the test hooks. `?tour=off` marks the first-time tours as seen
 * (GDD §10.1) so specs start on a plain Home; E2E-16 passes `tour: true` to see them. A fresh save
 * then gets the Daily reward card over Home (RULE-META-10), which `open` claims like a player
 * would (+10 coins on day 1) unless `daily: true` keeps it up.
 */
export async function open(
  page: Page,
  query = '',
  opts: { tour?: boolean; daily?: boolean } = {},
): Promise<void> {
  const params = new URLSearchParams(query.replace(/^\?/, ''));
  if (opts.tour !== true) params.set('tour', 'off');
  params.set('intro', 'off');
  const q = params.toString();
  await page.goto(`/${q ? `?${q}` : ''}`);
  await page.waitForFunction(() => window.__bb?.ready === true);
  await settled(page);
  if (opts.tour !== true && opts.daily !== true) await claimDaily(page);
}

/** The Daily reward's coins on day 1 of the streak (GDD RULE-META-10). */
export const DAILY_DAY1 = 10;

/**
 * Claim the Daily reward card if Home shows it (a fresh or reset save, once per day): it covers
 * Home and takes the clicks until claimed.
 */
export async function claimDaily(page: Page): Promise<void> {
  const card = page.getByTestId('daily-reward');
  if ((await card.count()) === 0) return;
  await page.getByRole('button', { name: /^Claim / }).click();
  await expect(card).toHaveCount(0);
}

/** Wait until no screen transition (GDD §10.1) is running, so hit-testing sees the real page. */
export async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() => document.documentElement.dataset['transitioning'] === undefined);
}

export async function startEndless(page: Page, seed: number): Promise<void> {
  await page.evaluate((s) => {
    window.__bb?.setSeed(s);
  }, seed);
  await page.getByRole('button', { name: 'Endless' }).click();
  await expect(page.getByTestId('game')).toBeVisible();
  await settled(page);
}

export function state(page: Page) {
  return page.evaluate(() => {
    const bb = window.__bb;
    if (!bb) throw new Error('no test hooks');
    return bb.state();
  });
}

export function cellCenter(page: Page, row: number, col: number): Promise<Pt> {
  return page.evaluate(
    ([r, c]) => {
      const bb = window.__bb;
      if (!bb) throw new Error('no test hooks');
      return bb.cellCenter(r, c);
    },
    [row, col] as const,
  );
}

export async function center(page: Page, testId: string): Promise<Pt> {
  const box = await page.getByTestId(testId).boundingBox();
  if (!box) throw new Error(`${testId} not visible`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * A one-finger touch drag through the app's real pointer path: pointerType 'touch' events on the
 * element under the finger (Playwright's touchscreen API only taps).
 */
export async function touchDrag(page: Page, from: Pt, to: Pt, steps = 8): Promise<void> {
  await page.evaluate(
    ({ from, to, steps }) => {
      const target = document.elementFromPoint(from.x, from.y) ?? document.body;
      const fire = (type: string, p: { x: number; y: number }) => {
        target.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 7,
            pointerType: 'touch',
            isPrimary: true,
            clientX: p.x,
            clientY: p.y,
            bubbles: true,
            cancelable: true,
            button: 0,
            buttons: type === 'pointerup' ? 0 : 1,
          }),
        );
      };
      fire('pointerdown', from);
      for (let i = 1; i <= steps; i++)
        fire('pointermove', {
          x: from.x + ((to.x - from.x) * i) / steps,
          y: from.y + ((to.y - from.y) * i) / steps,
        });
      fire('pointerup', to);
    },
    { from, to, steps },
  );
}

export async function fastForward(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__bb?.fastForward();
  });
}
