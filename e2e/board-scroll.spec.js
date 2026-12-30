import { test, expect } from '@playwright/test';
import { open, say, settled, state } from './helpers.js';

// Some browsers (WebKit on Linux, for one) scroll the board itself to show a focused field or a
// button out of view, even though it hides its overflow. The board turns any such scroll into a
// camera pan: the view moves there, the scroll goes back to 0, and the windows stay where the
// board's state says they are (so the board never drifts away from its own camera).
test('a scroll of the board becomes a camera pan; the windows move with the camera, not apart from it', async ({ page }) => {
  await open(page);
  await say(page, 'open notepad');
  const note = page.getByTestId('window-note');
  await expect(note).toBeVisible();
  await settled(page); // the window grows in when it opens: measure it at rest
  const cam0 = (await state(page)).camera;
  const box0 = await note.boundingBox();
  await page.evaluate(() => {
    const b = document.querySelector('[data-testid="board"]');
    b.scrollLeft = 120;
    b.scrollTop = 60;
  });
  await expect.poll(async () => (await state(page)).camera.x).toBe(cam0.x - 120);
  expect((await state(page)).camera.y).toBe(cam0.y - 60);
  expect(await page.evaluate(() => {
    const b = document.querySelector('[data-testid="board"]');
    return b.scrollLeft + b.scrollTop;
  })).toBe(0);
  // where the window is drawn matches the camera: it moved by exactly the pan
  await expect.poll(async () => Math.round((await note.boundingBox()).x)).toBe(Math.round(box0.x - 120));
  expect(Math.round((await note.boundingBox()).y)).toBe(Math.round(box0.y - 60));
});
