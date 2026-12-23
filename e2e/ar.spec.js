import { test, expect } from '@playwright/test';
import { open, run, say, state, download, hands, hold } from './helpers.js';

test.beforeEach(async ({ page }) => {
  await open(page);
});

/** A PNG of an object on a plain background, made in the page. */
const objectPhoto = (page) =>
  page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 400;
    c.height = 300;
    const x = c.getContext('2d');
    x.fillStyle = '#f2f2ee';
    x.fillRect(0, 0, 400, 300);
    const g = x.createRadialGradient(180, 130, 10, 200, 150, 110);
    g.addColorStop(0, '#9be7ff');
    g.addColorStop(1, '#1565c0');
    x.fillStyle = g;
    x.beginPath();
    x.ellipse(200, 150, 110, 90, 0, 0, Math.PI * 2);
    x.fill();
    return c.toDataURL('image/png').split(',')[1];
  });

const ar = (page) => page.getByTestId('window-ar3d');
const arWin = async (page) => (await state(page)).windows.find((w) => w.kind === 'ar3d');

test('AR studio: a photo becomes a closed 3D element, kept as depth rules, exported as glTF', async ({ page }) => {
  await say(page, 'photo to 3d');
  await expect(ar(page)).toBeVisible();
  await ar(page).getByTestId('ar-upload').setInputFiles({ name: 'mug.png', mimeType: 'image/png', buffer: Buffer.from(await objectPhoto(page), 'base64') });
  const stats = ar(page).getByTestId('ar-stats');
  await expect(stats).toBeVisible();
  expect(Number(await stats.getAttribute('data-vertices'))).toBeGreaterThan(1000);
  await expect(stats).toHaveAttribute('data-cut', 'object'); // cut out from the plain background
  await expect(stats).toContainText('rules');
  const w = await arWin(page);
  expect(w.props.src.startsWith('data:image/jpeg')).toBe(true);
  expect(w.props.rules.payload).toBeTruthy(); // depth stored as rules, not raw
  expect(w.props.gw).toBe(160);
  // export: a binary glTF any 3D / AR viewer opens
  const file = await download(page, () => ar(page).getByTestId('ar-export').click());
  expect(file.name.endsWith('.glb')).toBe(true);
  expect(file.bytes.subarray(0, 4).toString('latin1')).toBe('glTF');
  expect(file.bytes.readUInt32LE(8)).toBe(file.bytes.length);
  // the photo card cut keeps the whole picture
  await ar(page).getByTestId('ar-cut').selectOption('card');
  await expect(stats).toHaveAttribute('data-cut', 'card');
});

test('AR studio: turn the element by drag or by hand pinch; the window stays where it is', async ({ page }) => {
  await run(page, 'open 3d');
  await ar(page).getByTestId('ar-sample').click();
  await expect(ar(page).getByTestId('ar-stats')).toBeVisible();
  await ar(page).getByTestId('ar-spin').click(); // stop the turntable
  await expect(ar(page).getByTestId('ar-spin')).toHaveAttribute('aria-pressed', 'false');
  const cv = ar(page).getByTestId('ar-canvas');
  const box = await cv.boundingBox();
  const win0 = await arWin(page);
  const yaw = async () => Number(await cv.getAttribute('data-yaw'));
  const y0 = await yaw();
  // a pointer drag (mouse or finger)
  await cv.dispatchEvent('pointerdown', { clientX: box.x + 60, clientY: box.y + box.height / 2, pointerId: 11, button: 0, isPrimary: true });
  await page.evaluate(([x, y]) => {
    for (let i = 1; i <= 6; i++) window.dispatchEvent(new PointerEvent('pointermove', { clientX: x + i * 25, clientY: y, pointerId: 11, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: x + 150, clientY: y, pointerId: 11, bubbles: true }));
  }, [box.x + 60, box.y + box.height / 2]);
  await expect.poll(yaw).toBeGreaterThan(y0 + 1);
  // a hand pinch on the 3D view turns the element too (the view owns the pinch)
  await run(page, 'hands on');
  await page.waitForFunction(() => typeof window.__omniHands === 'function');
  const y1 = await yaw();
  const sx = box.x + box.width * 0.35;
  const sy = box.y + box.height * 0.55;
  const frames = [...hold('open', sx, sy, 4), ...hold('pinch', sx, sy, 5)];
  for (let i = 1; i <= 10; i++) frames.push({ pose: 'pinch', x: sx + i * 15, y: sy });
  frames.push(...hold('open', sx + 150, sy, 8));
  await hands(page, frames);
  await expect.poll(yaw).toBeGreaterThan(y1 + 0.5);
  const win1 = await arWin(page);
  expect([win1.x, win1.y]).toEqual([win0.x, win0.y]);
});

test('AR studio: hologram look, and voice export', async ({ page }) => {
  await run(page, 'open ar studio');
  await ar(page).getByTestId('ar-sample').click();
  await expect(ar(page).getByTestId('ar-stats')).toBeVisible();
  await ar(page).getByTestId('ar-holo').click();
  await expect(ar(page).getByTestId('ar-stage')).toHaveClass(/holo/);
  expect((await arWin(page)).props.holo).toBe(true);
  const file = await download(page, () => say(page, 'export the 3d model'));
  expect(file.bytes.subarray(0, 4).toString('latin1')).toBe('glTF');
});
