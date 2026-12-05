import { expect, test } from '@playwright/test';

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

  await page.goto('/');
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bounceback' })).toBeVisible();

  const csp = await page.evaluate(
    () => (window as unknown as { __cspViolations: string[] }).__cspViolations,
  );
  expect(csp).toEqual([]);
  expect(errors).toEqual([]);
});
