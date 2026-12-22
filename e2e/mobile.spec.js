import { test, expect } from '@playwright/test';
import { open, say, state } from './helpers.js';

test('phone/iPad: installable (manifest + service worker file), launch by tap', async ({ page, request }) => {
  await open(page, { launch: false });
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const m = await (await request.get(href)).json();
  expect(m.display).toBe('standalone');
  expect(m.icons.length).toBeGreaterThan(0);
  expect((await request.get('/sw.js')).ok()).toBe(true);
  await expect(page.locator('meta[name=viewport]')).toHaveAttribute('content', /viewport-fit=cover/);
  await page.getByTestId('punch-it').tap();
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/touch/);
});

test('phone/iPad: windows fit the screen; the orb opens the apps sheet; tap opens an app', async ({ page }) => {
  await open(page, { launch: false });
  await page.getByTestId('punch-it').tap();
  await page.getByTestId('orb').tap();
  const dock = page.getByTestId('dock');
  await expect(dock).toHaveClass(/open/);
  await page.getByTestId('dock-calendar').tap();
  const win = page.getByTestId('window-calendar');
  await expect(win).toBeVisible();
  const vp = page.viewportSize();
  const b = await win.boundingBox();
  expect(b.width).toBeLessThanOrEqual(vp.width);
  expect(b.height).toBeLessThanOrEqual(vp.height);
});

test('phone/iPad: two-finger pinch zooms the board, one finger pans', async ({ page }) => {
  await open(page, { launch: false });
  await page.getByTestId('punch-it').tap();
  await expect(page.getByTestId('board')).toBeVisible();
  const z0 = (await state(page)).camera.zoom;
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid=board]');
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const ev = (type, id, x, y, target = el) => target.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: id === 1 }));
    ev('pointerdown', 1, cx - 40, cy);
    ev('pointerdown', 2, cx + 40, cy);
    for (let i = 1; i <= 10; i++) {
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'touch', clientX: cx - 40 - i * 10, clientY: cy, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 2, pointerType: 'touch', clientX: cx + 40 + i * 10, clientY: cy, bubbles: true }));
    }
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, pointerType: 'touch', bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2, pointerType: 'touch', bubbles: true }));
  });
  await expect.poll(async () => (await state(page)).camera.zoom).toBeGreaterThan(z0 * 1.8);
  const x0 = (await state(page)).camera.x;
  const box = await page.getByTestId('board').boundingBox();
  await page.evaluate(([x, y]) => {
    const el = document.querySelector('[data-testid=board]');
    el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 5, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 5, pointerType: 'touch', clientX: x + 120, clientY: y, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 5, pointerType: 'touch', bubbles: true }));
  }, [box.x + 30, box.y + box.height - 160]);
  await expect.poll(async () => (await state(page)).camera.x).toBeGreaterThan(x0 + 100);
});

test('phone/iPad: twin and tasks work by touch', async ({ page }) => {
  await open(page, { launch: false });
  await page.getByTestId('punch-it').tap();
  await say(page, 'open my twin');
  const twin = page.getByTestId('window-twin');
  await twin.getByTestId('twin-task').fill('new sticky note');
  await twin.getByTestId('twin-assign').tap();
  await expect(twin.getByTestId('twin-jobs')).toContainText('new sticky note');
});
