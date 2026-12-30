import { test, expect } from '@playwright/test';
import { open, say, run, state, hands, hold } from './helpers.js';

// Who is at the helm: asked after PUNCH IT, one person by default, a crew when allowed.

test('after PUNCH IT the app asks who is at the helm; solo by default; crew mode by voice', async ({ page }) => {
  await open(page, { query: '&crew' });
  await expect(page.getByTestId('crew-dialog')).toBeVisible();
  await page.getByTestId('crew-name').fill('Kumar');
  await page.getByTestId('crew-start').click();
  await expect(page.getByTestId('crew-dialog')).toHaveCount(0);
  await expect(page.getByTestId('crew-chip')).toContainText('Kumar');
  const crew = () => page.evaluate(() => JSON.parse(localStorage.getItem('omni.crew.v1')));
  expect((await crew()).mode).toBe('solo');
  expect((await say(page, 'who is at the helm')).result).toMatch(/Kumar is at the helm \(solo\)/);

  await say(page, 'add persona Priya');
  await expect(page.getByTestId('crew-panel')).toBeVisible();
  await page.getByTestId('crew-close').click();
  await say(page, 'crew mode on');
  let c = await crew();
  expect(c.mode).toBe('crew');
  expect(c.people.map((p) => p.name)).toEqual(['Kumar', 'Priya']);
  await say(page, 'solo mode');
  expect((await crew()).mode).toBe('solo');

  // the names and prints are never part of the workspace (exports, share links)
  // (the saved workspace is what exports, share links and cloud saves are made from)
  await run(page, 'open notes');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('omni.workspace.v1') || '')).toContain('note');
  const doc = await page.evaluate(() => localStorage.getItem('omni.workspace.v1'));
  expect(doc).not.toContain('Priya');
  expect(doc).not.toContain('Kumar');

  // the next visit fills the name in
  await page.goto('/?nosw&fakehands&crew');
  await page.getByTestId('punch-it').click();
  await expect(page.getByTestId('crew-name')).toHaveValue('Kumar');
});

test('closeness: a hand far from the camera does nothing; the same hand near acts', async ({ page }) => {
  // closeness is off by default (anywhere in the room); this person chose "near"
  await page.addInitScript(() => localStorage.setItem('omni.crew.v1', JSON.stringify({ mode: 'solo', ownerId: 'p1', people: [{ id: 'p1', name: '' }], guests: false, closeness: 'near', closenessChosen: true, match: 'medium' })));
  await open(page);
  await run(page, 'hands on');
  await run(page, 'open tasks');
  const W = page.viewportSize().width;
  const H = page.viewportSize().height;
  const n = (await state(page)).windows.length;
  // thumbs down (undo) from across the room: the palm is tiny in the frame
  await hands(page, hold('thumbs-down', W * 0.5, H * 0.5, 30).map((f) => ({ ...f, size: 0.06 })));
  expect((await state(page)).windows.length).toBe(n);
  await hands(page, [...hold('open', W * 0.5, H * 0.5, 4), ...hold('thumbs-down', W * 0.5, H * 0.5, 30)]);
  expect((await state(page)).windows.length).toBe(n - 1);
});
