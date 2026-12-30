import { test, expect } from '@playwright/test';
import { open, say, settled, state } from './helpers.js';

// Browsers scroll the board to show a focused field or a button out of view, even though it hides
// its overflow (WebKit on Linux does it on focus, Playwright before every click). The windows sit in
// a pane whose scroll rests in the middle of a large room, so it can scroll any way; every scroll
// becomes a camera pan and the pane goes back to the middle. Resting at 0 instead trapped windows
// above or left of the view (a scroll cannot go below 0), and clicks on them timed out.
const pane = (page) => page.evaluate(() => {
  const p = document.querySelector('[data-testid="board-pane"]');
  return { x: p.scrollLeft, y: p.scrollTop };
});
const scrollBy = (page, dx, dy) => page.evaluate(([dx, dy]) => {
  const p = document.querySelector('[data-testid="board-pane"]');
  p.scrollLeft += dx;
  p.scrollTop += dy;
}, [dx, dy]);

test('a scroll of the board becomes a camera pan, either way; the windows move with the camera', async ({ page }) => {
  await open(page);
  await say(page, 'open notepad');
  const note = page.getByTestId('window-note');
  await expect(note).toBeVisible();
  await settled(page); // the window grows in when it opens: measure it at rest
  const rest = await pane(page);
  expect(rest.x).toBeGreaterThan(1000); // resting mid-room, room to scroll left and up
  expect(rest.y).toBeGreaterThan(1000);
  const cam0 = (await state(page)).camera;
  const box0 = await note.boundingBox();

  // right and down
  await scrollBy(page, 120, 60);
  await expect.poll(async () => (await state(page)).camera.x).toBe(cam0.x - 120);
  expect((await state(page)).camera.y).toBe(cam0.y - 60);
  expect(await pane(page)).toEqual(rest);
  await expect.poll(async () => Math.round((await note.boundingBox()).x)).toBe(Math.round(box0.x - 120));
  expect(Math.round((await note.boundingBox()).y)).toBe(Math.round(box0.y - 60));

  // left and up, past where it started: the way a scroll resting at 0 could never go
  await scrollBy(page, -300, -200);
  await expect.poll(async () => (await state(page)).camera.x).toBe(cam0.x + 180);
  expect((await state(page)).camera.y).toBe(cam0.y + 140);
  expect(await pane(page)).toEqual(rest);
  await expect.poll(async () => Math.round((await note.boundingBox()).x)).toBe(Math.round(box0.x + 180));

  // a window pushed above the view: the browser brings its title back, and the click lands
  // (only just above: the board draws only windows near the view)
  const top = await page.evaluate(() => document.querySelector('[data-testid="board-pane"]').getBoundingClientRect().top);
  const b = await note.boundingBox();
  await scrollBy(page, 0, Math.round(b.y - top + 120));
  await expect.poll(async () => (await note.boundingBox())?.y ?? 1e9).toBeLessThan(top - 60);
  await note.getByTestId('win-title').click({ timeout: 15_000 });
  await expect(note.getByTestId('win-title')).toBeInViewport();
  expect(await pane(page)).toEqual(rest);
});
