import { test, expect } from '@playwright/test';
import { open, say, state } from './helpers.js';

// Lifetime share links: the board is inside the link (#w=…), shown with a QR code. Runs in every
// edition (lite has no cloud, so only the lifetime link there).

async function shareLink(page) {
  await say(page, 'share');
  const dialog = page.getByTestId('share-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-mode', 'lifetime');
  await expect(page.getByTestId('share-qr')).toBeVisible();
  const url = await page.getByTestId('share-url').inputValue();
  expect(url).toMatch(/#w=[zj][A-Za-z0-9_-]+$/);
  return url.slice(url.indexOf('#'));
}

test('share: lifetime link with a QR code opens the same board in another browser', async ({ page, browser }) => {
  await open(page);
  await say(page, 'new sticky note');
  await page.getByTestId('window-sticky').locator('textarea').fill('Rendezvous at the north dock');
  await say(page, 'add task pack the gear');
  await expect.poll(async () => (await state(page)).windows.map((w) => `${w.kind}:${w.props?.text || ''}`).sort()).toEqual(['sticky:Rendezvous at the north dock', 'tasks:']);
  const hash = await shareLink(page);
  // a real, scannable QR code (version 1–40)
  const version = Number(await page.getByTestId('share-qr').getAttribute('data-version'));
  expect(version).toBeGreaterThan(0);
  expect(version).toBeLessThanOrEqual(40);
  await expect(page.getByTestId('share-note')).toContainText('never expires');
  await page.getByTestId('share-close').click();
  await expect(page.getByTestId('share-dialog')).toHaveCount(0);

  // the other browser is the same kind of device (phone, iPad or desktop)
  const { defaultBrowserType, ...device } = test.info().project.use;
  const ctx = await browser.newContext(device);
  const p2 = await ctx.newPage();
  await p2.goto(`/?nosw&fakehands${hash}`);
  await p2.getByTestId('punch-it').click();
  // first the board itself (what the link carried), then what is on screen
  await expect.poll(async () => (await state(p2)).windows.map((w) => `${w.kind}:${w.props?.text || ''}`).sort(), { timeout: 10000 }).toEqual(['sticky:Rendezvous at the north dock', 'tasks:']);
  // a narrow phone may fit both only as tiles, with just the focused window drawn: step focus to the note
  await expect(async () => {
    const st = await state(p2);
    const note = st.windows.find((w) => w.kind === 'sticky');
    if (st.focusId !== note.id) await say(p2, 'next window'); // only step while the note is not focused
    await expect(p2.getByTestId('window-sticky').locator('textarea')).toHaveValue('Rendezvous at the north dock', { timeout: 3000 });
  }).toPass({ timeout: 15000 });
  expect((await state(p2)).tasks.map((t) => t.title)).toContain('pack the gear');
  // the board now lives in that browser: the link is gone from the address bar
  expect(new URL(p2.url()).hash).toBe('');
  await ctx.close();
});

test('share: opening a link keeps your own board; "restore previous workspace" brings it back', async ({ page }) => {
  await open(page);
  await say(page, 'new sticky note');
  await page.getByTestId('window-sticky').locator('textarea').fill('Shared plan');
  await page.waitForTimeout(300);
  const hash = await shareLink(page);
  await page.getByTestId('share-close').click();

  await page.getByTestId('window-sticky').locator('textarea').fill('My own notes');
  await page.waitForTimeout(800); // saved in this browser
  await page.goto(`/?nosw&fakehands${hash}`);
  await page.getByTestId('punch-it').click();
  await expect(page.getByTestId('window-sticky').locator('textarea')).toHaveValue('Shared plan');
  await say(page, 'restore previous workspace');
  await expect(page.getByTestId('window-sticky').locator('textarea')).toHaveValue('My own notes');
});

test('share: a damaged link explains itself and leaves the board alone', async ({ page }) => {
  await open(page);
  await say(page, 'new sticky note');
  await page.waitForTimeout(500);
  await page.goto('/?nosw&fakehands#w=zAAAA-broken');
  await expect(page.getByText(/Could not open the shared link/)).toBeVisible();
  expect((await state(page)).windows.some((w) => w.kind === 'sticky')).toBe(true);
});
