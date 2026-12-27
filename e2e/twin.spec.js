import { test, expect } from '@playwright/test';
import { open, run, say, state } from './helpers.js';

const PHOTO = 'apps/web/public/icon.svg';

test('photo -> holographic AR twin with an identity code; the photo itself is not kept', async ({ page }) => {
  await open(page);
  await say(page, 'open my twin');
  const twin = page.getByTestId('window-twin');
  await expect(twin).toBeVisible();
  await twin.getByTestId('twin-upload').setInputFiles(PHOTO);
  await expect(twin.getByTestId('twin-id')).toHaveText(/^OMNI-[0-9A-F]{4}-[0-9A-F]{4}$/);
  await expect(twin.getByTestId('twin-avatar').locator('img')).toBeVisible();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('omni.twin.avatar.v1')));
  expect(stored.img).toMatch(/^data:image\/png;base64,/);
  expect(Object.keys(stored).sort()).toEqual(['at', 'id', 'img']);
});

test('approve mode: the twin prepares while you are away and waits; you approve when back', async ({ page }) => {
  await open(page);
  await say(page, 'open my twin');
  await say(page, 'assign schedule a review with ana friday at 3 to my twin');
  await page.evaluate(() => window.__omni.presence('away'));
  const twin = page.getByTestId('window-twin');
  await expect(twin.getByTestId('twin-approvals')).toBeVisible();
  expect((await state(page)).meetings.length).toBe(0); // nothing changed yet
  await page.evaluate(() => window.__omni.presence('here'));
  await expect(page.getByTestId('toast').filter({ hasText: 'Welcome back' })).toBeVisible();
  await twin.getByTestId('twin-approve').click();
  await expect.poll(async () => (await state(page)).meetings.length).toBe(1);
  const s = await state(page);
  expect(s.tasks[0].done).toBe(true);
  expect(s.twin.jobs[0].status).toBe('done');
});

test('auto mode: the twin completes tasks on its own while you are away', async ({ page }) => {
  await open(page);
  await say(page, 'open my twin');
  await say(page, 'let my twin finish without approval');
  await say(page, 'add task new sticky note');
  await say(page, 'add task think about the hiring plan');
  await say(page, 'give all tasks to my twin');
  await page.evaluate(() => window.__omni.presence('away'));
  await expect.poll(async () => (await state(page)).twin.jobs.map((j) => j.status).sort().join(), { timeout: 15_000 }).toBe('done,done');
  const s = await state(page);
  expect(s.windows.some((w) => w.kind === 'sticky')).toBe(true);
  expect(s.tasks.find((t) => t.title === 'new sticky note').done).toBe(true);
  // a task with no command behind it goes to Omnistack (the e2e mock), so the twin finishes it too
  expect(s.tasks.find((t) => t.title === 'think about the hiring plan').done).toBe(true);
});

test('approve all by voice', async ({ page }) => {
  await open(page);
  await say(page, 'open my twin');
  await say(page, 'add task new document');
  await say(page, 'add task open notepad');
  await say(page, 'give all tasks to my twin');
  await page.getByTestId('window-twin').getByTestId('twin-run').click();
  await expect.poll(async () => (await state(page)).twin.jobs.filter((j) => j.status === 'awaiting').length).toBe(2);
  await say(page, 'approve all');
  await expect.poll(async () => (await state(page)).twin.jobs.filter((j) => j.status === 'done').length).toBe(2);
  const kinds = (await state(page)).windows.map((w) => w.kind);
  expect(kinds).toContain('doc');
  expect(kinds).toContain('note');
});
