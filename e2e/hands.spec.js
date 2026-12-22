import { test, expect } from '@playwright/test';
import { open, run, state, hands, hold } from './helpers.js';

test.beforeEach(async ({ page }) => {
  await open(page);
  await run(page, 'hands on');
  await expect(page.getByTestId('hand-rail')).toBeVisible();
  await page.waitForFunction(() => typeof window.__omniHands === 'function');
});

test('air touch: hold an open hand over the orb and the apps unfold (dwell)', async ({ page }) => {
  const orb = await page.getByTestId('orb').boundingBox();
  await hands(page, hold('open', orb.x + orb.width / 2, orb.y + orb.height / 2, 30));
  await expect(page.getByTestId('dock')).toHaveClass(/open/);
  await expect(page.locator('.hand-cursor')).toHaveCount(1);
});

test('rail: pick move mode by air touch, then a pinch pans the board', async ({ page }) => {
  const btn = await page.getByTestId('mode-move').boundingBox();
  await hands(page, hold('open', btn.x + btn.width / 2, btn.y + btn.height / 2, 30));
  await expect.poll(async () => (await state(page)).settings.handMode).toBe('move');
  const cam0 = (await state(page)).camera;
  // relative to the screen, so the same gesture works on a phone, an iPad and a desktop
  const vp = page.viewportSize();
  const x0 = vp.width / 2 - 100;
  const y = vp.height / 2;
  const frames = [...hold('open', x0, y, 4), ...hold('pinch', x0, y, 4)];
  for (let i = 1; i <= 10; i++) frames.push({ pose: 'pinch', x: x0 + i * 20, y });
  frames.push(...hold('open', x0 + 200, y, 4));
  await hands(page, frames);
  const cam1 = (await state(page)).camera;
  expect(cam1.x - cam0.x).toBeGreaterThan(120);
});

test('select mode: pinch a title bar and carry the window', async ({ page }) => {
  await run(page, 'open notepad');
  const t = await page.getByTestId('window-note').locator('.win-name').boundingBox();
  const x0 = (await state(page)).windows[0].x;
  const sx = t.x + 20;
  const sy = t.y + t.height / 2;
  const frames = [...hold('open', sx, sy, 3), ...hold('pinch', sx, sy, 4)];
  for (let i = 1; i <= 10; i++) frames.push({ pose: 'pinch', x: sx + i * 15, y: sy });
  frames.push(...hold('open', sx + 150, sy, 4));
  await hands(page, frames);
  await expect.poll(async () => (await state(page)).windows[0].x).toBeGreaterThan(x0 + 100);
});

test('two pinching hands stretch the board (zoom); thumbs down undoes a layout change', async ({ page }) => {
  const z0 = (await state(page)).camera.zoom;
  const vp = page.viewportSize();
  const cx = vp.width / 2;
  const cy = vp.height / 2;
  const d = Math.min(130, vp.width * 0.12); // half the starting gap between the hands
  const step = Math.min(12, (vp.width / 2 - d - 16) / 10);
  const frames = [];
  for (let i = 0; i < 4; i++) frames.push([{ pose: 'pinch', x: cx - d, y: cy }, { pose: 'pinch', x: cx + d, y: cy }]);
  for (let i = 1; i <= 10; i++) frames.push([{ pose: 'pinch', x: cx - d - i * step, y: cy }, { pose: 'pinch', x: cx + d + i * step, y: cy }]);
  frames.push([{ pose: 'open', x: cx - d - 10 * step, y: cy }, { pose: 'open', x: cx + d + 10 * step, y: cy }]);
  await hands(page, frames);
  await expect.poll(async () => (await state(page)).camera.zoom).toBeGreaterThan(z0 * 1.3);

  await run(page, 'open notepad');
  await run(page, 'arrange ring');
  const before = (await state(page)).windows[0].x;
  await hands(page, hold('thumbs-down', cx, cy, 20));
  await expect.poll(async () => (await state(page)).log.some((l) => l.text === 'thumbs down')).toBe(true);
  expect((await state(page)).windows[0].x === before).toBe(false);
});

test('destructive controls need a longer, deliberate hold', async ({ page }) => {
  await run(page, 'open notepad');
  const close = await page.getByTestId('window-note').getByTestId('win-close').boundingBox();
  const cx = close.x + close.width / 2;
  const cy = close.y + close.height / 2;
  await hands(page, hold('open', cx, cy, 24)); // ~790 ms: enough for a normal button, not for close
  expect((await state(page)).windows.length).toBe(1);
  await hands(page, hold('open', cx, cy, 40)); // a steady second hold fires it
  await expect.poll(async () => (await state(page)).windows.length).toBe(0);
});
