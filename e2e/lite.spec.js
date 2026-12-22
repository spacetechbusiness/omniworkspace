import { test, expect } from '@playwright/test';
import { open, say, run, state } from './helpers.js';

test('lite edition: essentials + camera hands + AR twin; AI and data engine are locked lattice tiles', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('topbar')).toContainText('Lite');
  await page.getByTestId('orb').click();
  await expect(page.getByTestId('dock-doc')).toBeVisible();
  await expect(page.getByTestId('dock-twin')).toBeVisible();
  await expect(page.getByTestId('dock-locked-chart')).toBeVisible();
  await expect(page.getByTestId('dock-locked-ai')).toBeVisible();
  await expect(page.getByTestId('toggle-hands')).toBeVisible();

  const r = await say(page, 'load demo data');
  expect(r.refused).toBe(true);
  expect(r.result).toMatch(/locked in the Lite edition/);
  expect((await say(page, 'ask ai hello')).refused).toBe(true);
  expect((await say(page, 'omniverse theme')).refused).toBe(true);

  await say(page, 'open my twin');
  await expect(page.getByTestId('window-twin')).toBeVisible();
  await run(page, 'hands on');
  await expect(page.getByTestId('hand-rail')).toBeVisible();
  await say(page, 'save');
  await expect(page.getByTestId('toast').last()).toContainText(/Saved in this browser/);
  expect((await state(page)).cloud).toBeNull();
});

test('lite: no AI or data-engine chunks are downloaded', async ({ page }) => {
  const urls = [];
  page.on('request', (r) => urls.push(r.url()));
  await open(page);
  await say(page, 'new document');
  await say(page, 'open my twin');
  await page.waitForTimeout(500);
  expect(urls.some((u) => /AIChatApp|AIStudioApp|ChartApp|AnalysisApp/.test(u))).toBe(false);
});
