import { test, expect } from '@playwright/test';
import { open, run, say, state, settled } from './helpers.js';

/** Every control at an edge, with its box: nothing may reach into the hull. */
async function edges(page) {
  return page.evaluate(() => {
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
    };
    const pick = (sel) => [...document.querySelectorAll(sel)].filter((e) => {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0';
    }).map((e) => [sel, box(e)]);
    const side = document.querySelector('.sf-left');
    const sill = document.querySelector('.sf-sill');
    return {
      W: innerWidth,
      H: innerHeight,
      hull: side ? side.getBoundingClientRect().width : 0,
      hullB: sill ? sill.getBoundingClientRect().height : 0,
      items: [...pick('[data-testid="board"]'), ...pick('[data-testid="orb"]'), ...pick('.dock.open'), ...pick('.hand-rail'), ...pick('.cam-preview'), ...pick('.zoom-ctl')],
    };
  });
}

test('inside view: a thin hull with consoles; the board and every control stay clear of it', async ({ page }) => {
  await open(page);
  await run(page, 'hands on');
  await say(page, 'open notepad');
  await say(page, 'show apps');
  await expect(page.getByTestId('ship-frame')).toBeVisible();
  expect((await state(page)).settings.ship).toBe('in');
  await settled(page); // the apps menu slides up from below the screen on phones
  await page.waitForTimeout(400);
  const e = await edges(page);
  expect(e.hull).toBeGreaterThan(0);
  expect(e.hullB).toBeGreaterThan(0);
  // the ship is a thin frame: side pillars, sill and the top console together stay under ~12 %
  const shipArea = 2 * e.hull * e.H + e.hullB * e.W + 52 * e.W;
  expect(shipArea / (e.W * e.H)).toBeLessThan(0.13);
  expect(e.items.length).toBeGreaterThan(2);
  for (const [sel, b] of e.items) {
    expect(b.l, `${sel} left`).toBeGreaterThanOrEqual(e.hull - 0.5);
    expect(b.r, `${sel} right`).toBeLessThanOrEqual(e.W - e.hull + 0.5);
    expect(b.b, `${sel} bottom`).toBeLessThanOrEqual(e.H - e.hullB + 0.5);
  }
});

test('outside view: no hull, nothing but space; by voice, by the menu, remembered', async ({ page }) => {
  await open(page);
  await say(page, 'outside view');
  await expect(page.getByTestId('ship-frame')).toHaveCount(0);
  expect((await state(page)).settings.ship).toBe('out');
  const board = await page.getByTestId('board').boundingBox();
  expect(board.x).toBeLessThanOrEqual(0.5);
  expect(Math.abs(board.x + board.width - page.viewportSize().width)).toBeLessThanOrEqual(0.5);
  // back inside from the menu
  await page.getByTestId('menu').click();
  await page.getByTestId('menu-ship').click();
  await expect(page.getByTestId('ship-frame')).toBeVisible();
  await say(page, 'clear the ship');
  await expect(page.getByTestId('ship-frame')).toHaveCount(0);
  // the choice is remembered on this device
  // (saved 400 ms after the change)
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('omni.workspace.v1') || '{}').settings?.ship)).toBe('out');
});
