import { test, expect } from '@playwright/test';
import { open, run, say, state, settled } from './helpers.js';

// The apps menu: one vertical list grouped by pack (each group opens on its own), on the
// left, right, top or bottom, and never on top of the top bar, the hand rail or the orb.

const box = (page, id) => page.getByTestId(id).boundingBox();
const overlap = (a, b) => a && b && a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;

async function expectApart(page, ids) {
  await settled(page);
  const boxes = await Promise.all(ids.map((id) => box(page, id)));
  for (let i = 0; i < ids.length; i++) {
    expect(boxes[i], `${ids[i]} on screen`).toBeTruthy();
    for (let j = i + 1; j < ids.length; j++) expect(overlap(boxes[i], boxes[j]), `${ids[i]} overlaps ${ids[j]}`).toBe(false);
  }
}

test('apps menu: a vertical list, groups open and close on their own', async ({ page }) => {
  await open(page);
  await page.getByTestId('orb').click();
  const dock = page.getByTestId('dock');
  await expect(dock).toHaveClass(/open/);
  await settled(page); // measure after the menu has slid in
  // one app per row: every Office app sits below the previous one, same left edge
  const rows = await page.getByTestId('dock-group-office').locator('.dock-app').all();
  expect(rows.length).toBeGreaterThan(3);
  const b = await Promise.all(rows.map((r) => r.boundingBox()));
  for (let i = 1; i < b.length; i++) {
    expect(b[i].y).toBeGreaterThanOrEqual(b[i - 1].y + b[i - 1].height - 1);
    expect(Math.abs(b[i].x - b[0].x)).toBeLessThan(2);
  }
  // close the Office pack's group alone: Core stays open; the choice is remembered
  await page.getByTestId('dock-toggle-office').click();
  await expect(page.getByTestId('dock-doc')).toHaveCount(0);
  await expect(page.getByTestId('dock-note')).toBeVisible();
  expect((await state(page)).settings.dockGroups.office).toBe(false);
  await page.getByTestId('dock-toggle-office').click();
  await page.getByTestId('dock-doc').click();
  await expect(page.getByTestId('window-doc')).toBeVisible();
});

test('apps menu: left, right, top or bottom; nothing overlaps the top bar, hand rail or orb', async ({ page, isMobile }) => {
  test.setTimeout(150_000); // four sides, each measured after its slide-in
  await open(page);
  await run(page, 'hands on');
  await expect(page.getByTestId('hand-rail')).toBeVisible();
  await page.getByTestId('orb').click();
  await expect(page.getByTestId('dock')).toHaveClass(/open/);
  for (const side of ['left', 'right', 'top', 'bottom']) {
    if (isMobile) await run(page, `menu on the ${side}`); // the side buttons are hidden on phones (a bottom sheet)
    else await page.getByTestId(`dock-side-${side}`).click();
    const dock = page.getByTestId('dock');
    await expect(dock).toHaveAttribute('data-side', side);
    await expect(dock).toHaveClass(/open/);
    await page.waitForTimeout(400); // the slide-in
    await expectApart(page, ['topbar', 'dock', 'hand-rail', 'orb']);
  }
  // by voice, and remembered after a reload
  await say(page, 'put the menu on the right');
  expect((await state(page)).settings.dockSide).toBe('right');
  await page.waitForTimeout(600);
  await page.goto('/?nosw&fakehands');
  await page.getByTestId('punch-it').click();
  expect((await state(page)).settings.dockSide).toBe('right');
});
