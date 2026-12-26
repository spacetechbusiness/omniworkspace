import { test, expect } from '@playwright/test';
import { open, run, say, state, hands, hold, settled } from './helpers.js';

test.beforeEach(async ({ page }) => {
  await open(page);
  await run(page, 'hands on');
  await expect(page.getByTestId('hand-rail')).toBeVisible();
  await page.waitForFunction(() => typeof window.__omniHands === 'function');
});

test('air touch: hold an open hand over the orb and the apps unfold (dwell)', async ({ page }) => {
  const orb = await page.getByTestId('orb').boundingBox();
  await hands(page, hold('open', orb.x + orb.width / 2, orb.y + orb.height / 2, 40)); // medium: 850 ms still hold
  await expect(page.getByTestId('dock')).toHaveClass(/open/);
  await expect(page.locator('.hand-cursor')).toHaveCount(1);
});

test('rail: pick move mode by air touch, then a pinch pans the board', async ({ page }) => {
  const btn = await page.getByTestId('mode-move').boundingBox();
  await hands(page, hold('open', btn.x + btn.width / 2, btn.y + btn.height / 2, 40));
  await expect.poll(async () => (await state(page)).settings.handMode).toBe('move');
  const cam0 = (await state(page)).camera;
  // relative to the screen, so the same gesture works on a phone, an iPad and a desktop
  const vp = page.viewportSize();
  const x0 = vp.width / 2 - 100;
  const y = vp.height / 2;
  const frames = [...hold('open', x0, y, 4), ...hold('pinch', x0, y, 5)];
  for (let i = 1; i <= 10; i++) frames.push({ pose: 'pinch', x: x0 + i * 20, y });
  frames.push(...hold('open', x0 + 200, y, 8));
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
  const frames = [...hold('open', sx, sy, 4), ...hold('pinch', sx, sy, 5)];
  for (let i = 1; i <= 10; i++) frames.push({ pose: 'pinch', x: sx + i * 15, y: sy });
  frames.push(...hold('open', sx + 150, sy, 8));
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
  for (let i = 0; i < 5; i++) frames.push([{ pose: 'pinch', x: cx - d, y: cy }, { pose: 'pinch', x: cx + d, y: cy }]);
  for (let i = 1; i <= 10; i++) frames.push([{ pose: 'pinch', x: cx - d - i * step, y: cy }, { pose: 'pinch', x: cx + d + i * step, y: cy }]);
  frames.push([{ pose: 'open', x: cx - d - 10 * step, y: cy }, { pose: 'open', x: cx + d + 10 * step, y: cy }]);
  await hands(page, frames);
  await expect.poll(async () => (await state(page)).camera.zoom).toBeGreaterThan(z0 * 1.3);

  await run(page, 'open notepad');
  await run(page, 'arrange ring');
  const before = (await state(page)).windows[0].x;
  await hands(page, hold('thumbs-down', cx, cy, 24));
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

/** A pinch on the window's content (not its title bar) and a carry to the right. */
async function carryBy(page, kind, pick) {
  const box = await pick(page.getByTestId(`window-${kind}`));
  const before = (await state(page)).windows.find((w) => w.kind === kind).x;
  // a point well inside the content (below any toolbar), where nothing else is on top
  const sx = box.x + box.width / 2;
  const sy = box.y + box.height * 0.65;
  const frames = [...hold('open', sx, sy, 4), ...hold('pinch', sx, sy, 5)];
  for (let i = 1; i <= 10; i++) frames.push({ pose: 'pinch', x: sx + i * 15, y: sy });
  frames.push(...hold('open', sx + 150, sy, 8));
  await hands(page, frames);
  await expect.poll(async () => (await state(page)).windows.find((w) => w.kind === kind).x).toBeGreaterThan(before + 100);
  await expect(page.locator('body.dragging')).toHaveCount(0); // dropped
}

test('select mode: pinch a notepad or a document anywhere on its page and drag-drop the window', async ({ page }) => {
  await run(page, 'open notepad');
  await carryBy(page, 'note', (w) => w.locator('textarea').first().boundingBox());
  await run(page, 'new document'); // opens focused, on top
  await carryBy(page, 'doc', (w) => w.locator('.win-body').boundingBox());
});

test('sensitivity: travelling over the dock opens nothing; resting on one app opens it exactly once', async ({ page }) => {
  await run(page, 'show apps');
  await expect(page.getByTestId('dock')).toHaveClass(/open/);
  await settled(page);
  // only tiles fully on screen: on a phone the dock scrolls, and a sweep past the screen edge
  // would pin the cursor there (a hand parked at the edge is a hand at rest)
  const vp = page.viewportSize();
  const boxes = [];
  for (const t of await page.locator('.dock-app:not(.locked)').all()) {
    const bb = await t.boundingBox();
    if (bb && bb.y >= 0 && bb.x >= 0 && bb.y + bb.height <= vp.height - 8 && bb.x + bb.width <= vp.width) boxes.push(bb);
  }
  expect(boxes.length).toBeGreaterThan(3);
  const a = boxes[0];
  const b = boxes[boxes.length - 1];
  // sweep from the first tile to the last at about 300 px/s, never stopping
  const ax = a.x + a.width / 2;
  const ay = a.y + a.height / 2;
  const bx = b.x + b.width / 2;
  const by = b.y + b.height / 2;
  const steps = Math.max(8, Math.round(Math.hypot(bx - ax, by - ay) / 10));
  const sweep = Array.from({ length: steps + 1 }, (_, i) => ({ pose: 'open', x: ax + ((bx - ax) * i) / steps, y: ay + ((by - ay) * i) / steps }));
  await hands(page, sweep);
  expect((await state(page)).windows.length, 'a sweep opens nothing').toBe(0);
  // rest on the notepad tile for 3 s (the dock stays open on a wide screen, the hand stays put)
  const note = await page.getByTestId('dock-note').boundingBox();
  await hands(page, hold('open', note.x + note.width / 2, note.y + note.height / 2, 90));
  await expect.poll(async () => (await state(page)).windows.filter((w) => w.kind === 'note').length).toBe(1);
  await hands(page, hold('open', note.x + note.width / 2, note.y + note.height / 2, 60));
  expect((await state(page)).windows.filter((w) => w.kind === 'note').length, 'still one after resting longer').toBe(1);
});

test('sensitivity levels: chosen by voice or the menu, low needs a longer hold than high', async ({ page }) => {
  await say(page, 'hand sensitivity low');
  expect((await state(page)).settings.handSens).toBe('low');
  const orb = await page.getByTestId('orb').boundingBox();
  const ox = orb.x + orb.width / 2;
  const oy = orb.y + orb.height / 2;
  await hands(page, hold('open', ox, oy, 32)); // ~1 s: enough for medium, not for low (1.1 s still)
  await expect(page.getByTestId('dock')).not.toHaveClass(/open/);
  await hands(page, hold('open', ox + 1, oy, 30));
  await expect(page.getByTestId('dock')).toHaveClass(/open/);

  await page.getByTestId('menu').click();
  await page.getByTestId('menu-sens-high').click();
  expect((await state(page)).settings.handSens).toBe('high');
  await expect(page.getByTestId('menu-sens-high')).toHaveAttribute('aria-checked', 'true');
});
