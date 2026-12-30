import { test, expect } from '@playwright/test';
import { open, run, say, state, settled } from './helpers.js';

test('PUNCH IT launches the bridge; voice "punch it" plays the warp too', async ({ page }) => {
  await open(page, { launch: false });
  await expect(page.locator('canvas.starfield:not(.still)')).toBeVisible();
  await expect(page.getByText('An original starship-bridge design')).toBeVisible();
  await say(page, 'punch it');
  await expect(page.locator('.launch.warping')).toBeVisible();
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('board')).toBeVisible();
  expect((await state(page)).settings.launched).toBe(true);
});

test('orb folds and unfolds the app sidebar by click and voice', async ({ page }) => {
  await open(page);
  const dock = page.getByTestId('dock');
  await expect(dock).not.toHaveClass(/open/);
  await page.getByTestId('orb').click();
  await expect(dock).toHaveClass(/open/);
  await say(page, 'hide apps');
  await expect(dock).not.toHaveClass(/open/);
  await say(page, 'show apps');
  await expect(dock).toHaveClass(/open/);
  await page.getByTestId('dock-doc').click();
  await expect(page.getByTestId('window-doc')).toBeVisible();
});

test('windows: minimize to tray, restore, maximize, full screen + Esc, zoom controls', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Control+k');
  await page.getByTestId('palette-input').fill('new sticky note');
  await page.keyboard.press('Enter');
  const sticky = page.getByTestId('window-sticky');
  await expect(sticky).toBeVisible();
  await sticky.locator('textarea').fill('Call Ana about Q3');

  await sticky.getByTestId('win-min').click();
  await expect(sticky).toHaveCount(0);
  await page.getByTestId('tray-item').click();
  await expect(page.getByTestId('window-sticky')).toBeVisible();

  const before = (await state(page)).windows[0];
  await page.getByTestId('window-sticky').getByTestId('win-max').click();
  await expect.poll(async () => (await state(page)).windows[0].w).toBeGreaterThan(before.w);
  await page.getByTestId('window-sticky').getByTestId('win-max').click();
  await expect.poll(async () => (await state(page)).windows[0].w).toBe(before.w);

  await page.getByTestId('window-sticky').getByTestId('win-full').click();
  await expect(page.getByTestId('fullscreen')).toBeVisible();
  await expect(page.getByTestId('fullscreen').locator('textarea')).toHaveValue('Call Ana about Q3');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('fullscreen')).toHaveCount(0);

  await expect(page.getByTestId('zoom-value')).toHaveText('100%');
  await page.getByTestId('zoom-in').click();
  await expect(page.getByTestId('zoom-value')).toHaveText('125%');
  await page.getByTestId('zoom-out').click();
  await page.getByTestId('zoom-out').click();
  await expect(page.getByTestId('zoom-value')).toHaveText('80%');
  await page.getByTestId('zoom-fit').click();
  // the minimap is a big-screen aid: phones (narrow screens) hide it to keep the board clear
  if (page.viewportSize().width > 720) await expect(page.getByTestId('minimap')).toBeVisible();
  else await expect(page.getByTestId('minimap')).toBeHidden();
});

test('drag a window by its title bar; it snaps to the 24-unit lattice; undo restores', async ({ page }) => {
  await open(page);
  await run(page, 'open notepad');
  await settled(page); // grab the title bar once the window has finished opening
  const title = page.getByTestId('window-note').getByTestId('win-title');
  // a new window opens on screen, sized for this screen (not for a size the board had not reported yet)
  await expect(title).toBeInViewport({ ratio: 0.9 });
  const box = await title.boundingBox();
  const w0 = (await state(page)).windows[0];
  await page.mouse.move(box.x + 60, box.y + 15);
  await page.mouse.down();
  await page.mouse.move(box.x + 260, box.y + 115, { steps: 8 });
  await page.mouse.up();
  // the drop lands on the lattice once the release is handled (slower phones take a frame or two)
  await expect.poll(async () => { const w = (await state(page)).windows[0]; return Math.abs(w.x % 24) + Math.abs(w.y % 24); }).toBe(0);
  const w1 = (await state(page)).windows[0];
  expect(Math.abs(w1.x % 24)).toBe(0); // (-0 from the snap of a negative coordinate is fine)
  expect(Math.abs(w1.y % 24)).toBe(0);
  expect(Math.abs(w1.x - w0.x - 200)).toBeLessThanOrEqual(12);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await state(page)).windows[0].x).toBe(w0.x);
});

test('channels: voice and keyboard can say anything (space too); hands move space but never ask', async ({ page }) => {
  await open(page);
  const z0 = (await state(page)).camera.zoom;
  const r = await say(page, 'zoom in');
  expect(r.refused).toBeFalsy();
  await expect.poll(async () => (await state(page)).camera.zoom).toBeGreaterThan(z0);
  const k = await run(page, 'zoom out');
  expect(k.refused).toBeFalsy();
  // hands cannot create or ask: that needs words
  const h = await run(page, 'new document', 'hands');
  expect(h.refused).toBe(true);
  expect((await state(page)).log.some((l) => l.refused && l.text === 'new document')).toBe(true);
});

test('cosmic themes switch the whole bridge', async ({ page }) => {
  await open(page);
  for (const t of ['galaxy', 'multiverse', 'omniverse', 'universe']) {
    await say(page, `${t} theme`);
    await expect(page.locator('html')).toHaveClass(new RegExp(`theme-${t}`));
  }
  await say(page, 'light mode');
  await expect(page.locator('html')).toHaveClass(/theme-light/);
});
