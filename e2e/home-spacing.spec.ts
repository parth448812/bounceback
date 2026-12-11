import { expect, test } from '@playwright/test';
import { open } from './support';

// E2E-26 (Parth's 0.10 feedback, GDD §10.1): Resume run had no gap above the Levels/Shop tiles.
// The browser has no notch, so the 440×956 case adds the iPhone Pro Max's 62/34 pt safe areas
// to Home's padding the way env(safe-area-inset-*) does on the phone (Parth's screenshot).
for (const [w, h, top, bottom] of [
  [393, 852, 0, 0],
  [375, 667, 0, 0],
  [440, 956, 62, 34],
] as const) {
  test(`E2E-26 Resume run sits in its own row with even gaps at ${w}×${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page, '?board=prf04');
    if (top + bottom > 0)
      await page.addStyleTag({
        content: `.home{padding-top:${top + 12}px!important;padding-bottom:${bottom + 12}px!important}.home-stats{margin-bottom:${bottom + 16}px!important}`,
      });
    await expect(page.getByRole('button', { name: 'Resume run' })).toBeVisible();
    // Home's tiles rise in on the first visit: measure after that (finite) intro has finished.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
          .map((a) => a.finished),
      ),
    );
    const gaps = await page.evaluate(() => {
      const box = (s: string) => {
        const el = document.querySelector(s);
        if (!el) throw new Error(`no ${s}`);
        return el.getBoundingClientRect();
      };
      const d = box('.home .difficulty');
      const r = box('.home .resume-pill');
      const n = box('.home .home-nav');
      return { above: r.top - d.bottom, below: n.top - r.bottom };
    });
    expect(gaps.above).toBeGreaterThanOrEqual(14);
    expect(gaps.below).toBeGreaterThanOrEqual(14);
    expect(Math.abs(gaps.above - gaps.below)).toBeLessThanOrEqual(4);
  });
}
