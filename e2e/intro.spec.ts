import { expect, test } from '@playwright/test';
import { claimDaily } from './support';

test('E2E-20 the boot intro hands over to a usable Home', async ({ page }) => {
  await page.goto('/?tour=off', { waitUntil: 'commit' });
  await expect(page.locator('#boot-intro')).toHaveCount(1);
  await page.waitForFunction(() => window.__bb?.ready === true);
  // UI-63: Home's loops run on the intro's clock (start time + delay = the same epoch), so the
  // handoff doesn't jump them.
  const epochs = await loopEpochs(page);
  for (const e of epochs) expect(Math.abs(e - (epochs[0] ?? NaN))).toBeLessThan(2);
  // GDD §10.1a: about 1.5 s from first paint; CI runners get slack.
  await expect(page.locator('#boot-intro')).toHaveCount(0, { timeout: 5000 });
  expect(await page.evaluate(() => document.documentElement.dataset['intro'])).toBe('done');
  await expect(page.locator('.home .core-stage')).toBeVisible();
  await expect(page.locator('.home .home-title')).toBeVisible();
  await claimDaily(page);
  // UI-63: coming back to Home picks the loops up on the same clock, never restarting them.
  const home = (await loopEpochs(page)).slice(1);
  await page.getByRole('button', { name: /^Shop/ }).click();
  await expect(page.getByTestId('shop')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByTestId('home')).toBeVisible();
  const again = (await loopEpochs(page)).slice(1);
  expect(again).toHaveLength(home.length);
  for (const e of again) expect(Math.abs(e - (home[0] ?? NaN))).toBeLessThan(2);
  await page.getByRole('button', { name: 'Endless' }).click();
  await expect(page.getByTestId('game')).toBeVisible();
});

/**
 * Where each loop's clock starts (start time + delay, ms): the intro's ring spin if it is still
 * there, then Home's orbits, rings and Core pulse, once they have started (two frames).
 */
async function loopEpochs(page: import('@playwright/test').Page): Promise<number[]> {
  return page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const at = (sel: string, name: string) => {
      const a = document
        .querySelector(sel)
        ?.getAnimations()
        .find((x) => (x as CSSAnimation).animationName === name);
      const d = a?.effect?.getComputedTiming().delay;
      return typeof a?.startTime === 'number' && typeof d === 'number' ? a.startTime + d : NaN;
    };
    const intro = document.querySelector('#boot-intro .ring.r1')
      ? at('#boot-intro .ring.r1', 'spin')
      : NaN;
    const home = ['.orbit.o1', '.orbit.o2', '.orbit.o3', '.ring.r1', '.ring.r2'].map((s) =>
      at(`.home ${s}`, 'orbit-spin'),
    );
    home.push(at('.home .core-button i', 'pulse'));
    return [Number.isNaN(intro) ? (home[0] ?? NaN) : intro, ...home];
  });
}

test('E2E-21 without WebGL the boot intro gives way to a "couldn\'t start" screen', async ({
  page,
}) => {
  await page.addInitScript(() => {
    // A device or browser with no usable graphics (QA-T2-08): no WebGL, no WebGPU, and no 2D
    // canvas for Pixi's last fallback.
    Object.defineProperty(navigator, 'gpu', { value: undefined });
    const proto = HTMLCanvasElement.prototype as unknown as {
      getContext: (this: HTMLCanvasElement, id: string, ...a: unknown[]) => unknown;
    };
    const orig = proto.getContext;
    proto.getContext = function (this: HTMLCanvasElement, id: string, ...a: unknown[]) {
      if (['webgl', 'webgl2', 'experimental-webgl', '2d', 'webgpu'].includes(id)) return null;
      return orig.call(this, id, ...a);
    };
  });
  await page.goto('/?tour=off&intro=off');
  const card = page.getByTestId('boot-failure');
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toContainText("couldn't start");
  await expect(card).toContainText('WebGL');
  await expect(page.locator('#boot-intro')).toHaveCount(0);
  await Promise.all([
    page.waitForEvent('framenavigated'),
    card.getByRole('button', { name: 'Try again' }).click(),
  ]);
});
