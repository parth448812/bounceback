import { expect, test } from '@playwright/test';
import { claimDaily } from './support';

test('E2E-20 the boot intro hands over to a usable Home', async ({ page }) => {
  await page.goto('/?tour=off', { waitUntil: 'commit' });
  await expect(page.locator('#boot-intro')).toHaveCount(1);
  await page.waitForFunction(() => window.__bb?.ready === true);
  // UI-63: Home's orbits run on the intro's clock, so the handoff doesn't jump them.
  const drift = await page.evaluate(() => {
    const angle = (sel: string) => {
      const a = document
        .querySelector(sel)
        ?.getAnimations()
        .find((x) => (x as CSSAnimation).animationName.endsWith('spin'));
      const p = a?.effect?.getComputedTiming().progress;
      return typeof p === 'number' ? p * 360 : NaN;
    };
    const out: number[] = [];
    for (const o of ['o1', 'o2', 'o3']) {
      const d = Math.abs(angle(`.home .orbit.${o}`) - angle(`#boot-intro .orbit.${o}`));
      out.push(Math.min(d, 360 - d));
    }
    return out;
  });
  if (drift.every((d) => !Number.isNaN(d))) for (const d of drift) expect(d).toBeLessThan(1);
  // GDD §10.1a: about 1.5 s from first paint; CI runners get slack.
  await expect(page.locator('#boot-intro')).toHaveCount(0, { timeout: 5000 });
  expect(await page.evaluate(() => document.documentElement.dataset['intro'])).toBe('done');
  await expect(page.locator('.home .core-stage')).toBeVisible();
  await expect(page.locator('.home .home-title')).toBeVisible();
  await claimDaily(page);
  await page.getByRole('button', { name: 'Endless' }).click();
  await expect(page.getByTestId('game')).toBeVisible();
});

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
