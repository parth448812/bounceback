import { expect, test, type Page } from '@playwright/test';
import { cellCenter, center, open, startEndless, state, touchDrag } from './support';

// Seed whose first queued piece is a Bumper (as in play.spec.ts).
const BUMPER_FIRST = 5;

type Box = { x: number; y: number; width: number; height: number };

async function box(page: Page, selector: string): Promise<Box> {
  const b = await page.locator(selector).first().boundingBox();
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

async function gameBoxes(page: Page): Promise<GameBoxes> {
  return {
    board: await box(page, '.board-frame'),
    hud: await box(page, '[data-testid="hud"]'),
    tray: await box(page, '[data-testid="tray-area"]'),
    bar: await box(page, '[data-testid="bottom-bar"]'),
  };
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
    '[data-screen="HOME"] [aria-label="Levels"]',
    '[data-screen="HOME"] [aria-label="Shop"]',
  ])
    expectInside(await box(page, sel), portrait, sel);

  await startEndless(page, BUMPER_FIRST);
  expectLaidOut(await gameBoxes(page), portrait);

  const landscape = { width: 1180, height: 820 };
  await page.setViewportSize(landscape);
  await expect
    .poll(async () => {
      const g = await gameBoxes(page);
      return g.hud.x >= g.board.x + g.board.width;
    })
    .toBe(true);
  const g = await gameBoxes(page);
  expectLaidOut(g, landscape);
  expect(g.bar.x).toBeGreaterThanOrEqual(g.board.x + g.board.width);
  expect(g.board.height).toBeGreaterThan(landscape.height * 0.85);
  await expect(page.getByTestId('turn')).toHaveText(/Turn 1/);

  await touchDrag(page, await center(page, 'tray-active'), await cellCenter(page, 5, 1));
  expect((await state(page)).tentative).toEqual({ type: 'bumper', at: { row: 5, col: 1 } });
});
