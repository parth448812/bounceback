import { expect, test, type Page } from '@playwright/test';
import { cellCenter, center, open, startEndless, state, touchDrag } from './support';

// Seed whose first queued piece is a Bumper (as in play.spec.ts).
const BUMPER_FIRST = 5;

type Box = { x: number; y: number; width: number; height: number };

async function box(page: Page, selector: string, timeout?: number): Promise<Box> {
  const b = await page
    .locator(selector)
    .first()
    .boundingBox(timeout === undefined ? undefined : { timeout });
  if (!b) throw new Error(`${selector} not visible`);
  return b;
}

function expectInside(b: Box, vp: { width: number; height: number }, tag: string): void {
  expect(b.x, `${tag} left`).toBeGreaterThanOrEqual(-0.5);
  expect(b.y, `${tag} top`).toBeGreaterThanOrEqual(-0.5);
  expect(b.x + b.width, `${tag} right`).toBeLessThanOrEqual(vp.width + 0.5);
  expect(b.y + b.height, `${tag} bottom`).toBeLessThanOrEqual(vp.height + 0.5);
}

function overlaps(a: Box, b: Box): boolean {
  const e = 0.5;
  return (
    a.x + e < b.x + b.width &&
    b.x + e < a.x + a.width &&
    a.y + e < b.y + b.height &&
    b.y + e < a.y + a.height
  );
}

type GameBoxes = { board: Box; hud: Box; tray: Box; bar: Box };

/**
 * All four game boxes from one page call. Four locator probes after a rotate were too slow on
 * CI's software-rendered Chrome (each `boundingBox` timed out while the canvas re-rendered).
 */
async function gameBoxes(page: Page): Promise<GameBoxes> {
  const got = await page.evaluate(() => {
    const read = (sel: string) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    return {
      board: read('.board-frame'),
      hud: read('[data-testid="hud"]'),
      tray: read('[data-testid="tray-area"]'),
      bar: read('[data-testid="bottom-bar"]'),
    };
  });
  const { board, hud, tray, bar } = got;
  if (!board || !hud || !tray || !bar)
    throw new Error(`game boxes missing: ${JSON.stringify(got)}`);
  return { board, hud, tray, bar };
}

function expectLaidOut(g: GameBoxes, vp: { width: number; height: number }): void {
  const boxes: Record<string, Box> = g;
  const names = Object.keys(boxes);
  for (const n of names) {
    const b = boxes[n];
    if (b) expectInside(b, vp, n);
  }
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++) {
      const a = boxes[names[i] ?? ''];
      const b = boxes[names[j] ?? ''];
      if (a && b) expect(overlaps(a, b), `${names[i]} vs ${names[j]}`).toBe(false);
    }
}

test('E2E-19 iPad: scaled Home, portrait stack, rotate mid-run to the side column', async ({
  page,
}) => {
  // Page errors and console errors, reported if the rotate probe fails (CI-only miss).
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(`console: ${m.text()}`);
  });
  const portrait = { width: 820, height: 1180 };
  await page.setViewportSize(portrait);
  await open(page);
  const scale = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--ui-scale').trim(),
  );
  expect(scale).toBe('1.3');
  // Selectors avoid the inner markup of the difficulty switch and tiles, which other work restyles.
  for (const sel of [
    '[data-screen="HOME"] button[aria-label="Endless"]',
    '[data-screen="HOME"] [aria-label="Difficulty"]',
    '[data-screen="HOME"] .levels-tile',
    '[data-screen="HOME"] .shop-tile',
  ])
    expectInside(await box(page, sel), portrait, sel);

  await startEndless(page, BUMPER_FIRST);
  const pg = await gameBoxes(page);
  expectLaidOut(pg, portrait);
  // Breathing room: the glowing piece card never touches the board (GDD §10.4).
  const card = await box(page, '[data-testid="tray-active"]');
  expect(card.y - (pg.board.y + pg.board.height)).toBeGreaterThanOrEqual(12);

  const landscape = { width: 1180, height: 820 };
  await page.setViewportSize(landscape);
  // Report the arrangement and boxes on failure, so a CI-only miss says what it saw.
  await expect
    .poll(
      async () => {
        // One page call per probe, so a slow CI frame reports what it saw instead of
        // hanging the predicate (CI Chromium timed out "waiting on the predicate").
        try {
          const g = await gameBoxes(page);
          const arr = await page.evaluate(() => document.documentElement.dataset['arrangement']);
          const ok = g.hud.x >= g.board.x + g.board.width;
          if (!ok)
            console.log(
              `E2E-19 probe: ${String(arr)} hud.x=${g.hud.x} board=${g.board.x}+${g.board.width}`,
            );
          return ok
            ? 'side'
            : `${String(arr)} hud.x=${g.hud.x} board=${g.board.x}+${g.board.width}`;
        } catch (e) {
          const seen = await Promise.race([
            page.evaluate(() => ({
              screens: [...document.querySelectorAll<HTMLElement>('[data-screen]')].map(
                (el) => el.dataset['screen'],
              ),
              text: document.body.innerText.slice(0, 200),
              vw: innerWidth,
            })),
            new Promise((r) =>
              setTimeout(() => {
                r('page did not answer in 1 s');
              }, 1000),
            ),
          ]);
          const miss = `not laid out yet: ${e instanceof Error ? e.message.split('\n')[0] : String(e)} | ${JSON.stringify(seen)} | ${errs.slice(-5).join(' ; ')}`;
          // Printed at once: a cancelled CI run never reaches the end-of-run error summary.
          console.log(`E2E-19 probe: ${miss}`);
          return miss;
        }
      },
      { timeout: 30_000 },
    )
    .toBe('side');
  const g = await gameBoxes(page);
  expectLaidOut(g, landscape);
  expect(g.bar.x).toBeGreaterThanOrEqual(g.board.x + g.board.width);
  expect(g.board.height).toBeGreaterThan(landscape.height * 0.85);
  await expect(page.getByTestId('turn')).toHaveText(/Turn 1/);

  await touchDrag(page, await center(page, 'tray-active'), await cellCenter(page, 5, 1));
  expect((await state(page)).tentative).toEqual({ type: 'bumper', at: { row: 5, col: 1 } });
});

test('E2E-19 iPad landscape Home: two columns with even spacing', async ({ page }) => {
  const landscape = { width: 1180, height: 820 };
  await page.setViewportSize(landscape);
  await open(page);
  // Measure after the entrance animations (title drop, stat pops); the loops never finish.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ),
  );
  const core = await box(page, '[data-screen="HOME"] button[aria-label="Endless"]');
  const diff = await box(page, '[data-screen="HOME"] [aria-label="Difficulty"]');
  const nav = await box(page, '[data-screen="HOME"] .home-nav');
  const stats = await box(page, '[data-testid="home-stats"]');
  for (const [b, tag] of [
    [core, 'Core'],
    [diff, 'difficulty'],
    [nav, 'tiles'],
    [stats, 'stats'],
  ] as const)
    expectInside(b, landscape, tag);
  expect(core.x + core.width).toBeLessThanOrEqual(nav.x);
  expect(nav.y - (diff.y + diff.height)).toBeGreaterThanOrEqual(12);
  expect(stats.y - (nav.y + nav.height)).toBeGreaterThanOrEqual(12);
});
