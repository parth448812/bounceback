import { expect, test } from '@playwright/test';
import { open } from './support';

test('E2E-01 cold load shows Home with no console errors or CSP violations', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.addInitScript(() => {
    const w = window as unknown as { __cspViolations: string[] };
    w.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      w.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });

  await open(page);
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bounceback' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Endless' })).toBeVisible();

  // Start a run too: the Pixi renderer must initialise without CSP violations.
  await page.getByRole('button', { name: 'Endless' }).click();
  await expect(page.getByTestId('game')).toBeVisible();
  await expect(page.locator('canvas')).toBeVisible();

  const csp = await page.evaluate(
    () => (window as unknown as { __cspViolations: string[] }).__cspViolations,
  );
  expect(csp).toEqual([]);
  expect(errors).toEqual([]);
});

test('E2E-08 emulated safe-area insets do not overlap any HUD or tray element', async ({
  page,
}) => {
  const vp = page.viewportSize() ?? { width: 440, height: 956 };
  await open(page, '?insets=62,0,34,0');
  await page.getByRole('button', { name: 'Endless' }).click();
  await expect(page.getByTestId('game')).toBeVisible();
  const ids = ['hud', 'tray-area', 'bottom-bar'];
  const boxes = [];
  for (const id of ids) {
    const b = await page.getByTestId(id).boundingBox();
    if (!b) throw new Error(`${id} missing`);
    boxes.push(b);
    expect(b.y, `${id} below the top inset`).toBeGreaterThanOrEqual(62);
    expect(b.y + b.height, `${id} above the bottom inset`).toBeLessThanOrEqual(vp.height - 34);
  }
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const c = boxes[j];
      if (!a || !c) continue;
      const overlap =
        a.x < c.x + c.width && c.x < a.x + a.width && a.y < c.y + c.height && c.y < a.y + a.height;
      expect(overlap, `${ids[i]} vs ${ids[j]}`).toBe(false);
    }
  for (const name of ['Pause']) {
    const b = await page.getByRole('button', { name }).boundingBox();
    expect(b?.y ?? 0).toBeGreaterThanOrEqual(62);
  }
  const tray = await page.getByTestId('tray-active').boundingBox();
  expect((tray?.y ?? 0) + (tray?.height ?? 0)).toBeLessThanOrEqual(vp.height - 34);
});
