import { test, expect } from '@playwright/test';
import { open, run, say, state, download, settled } from './helpers.js';

test.beforeEach(async ({ page }) => {
  await open(page);
});

const byKind = async (page, kind) => (await state(page)).windows.filter((w) => w.kind === kind);

test('templates: find the BRD and open it as a Doc; a flowchart opens as a Whiteboard diagram with editable labels', async ({ page }) => {
  await say(page, 'brd template');
  const t = page.getByTestId('window-templates');
  await expect(t).toBeVisible();
  await expect(t.getByTestId('tpl-search')).toHaveValue('brd');
  await t.locator('[data-id="babok-brd"]').click();
  await expect(t.getByTestId('tpl-preview')).toContainText('Business Requirements Document');
  await t.getByTestId('tpl-use').click();
  await expect.poll(async () => (await byKind(page, 'doc')).length).toBe(1);
  const doc = (await byKind(page, 'doc'))[0];
  expect(doc.props.text).toMatch(/^# Business Requirements Document \(BRD\)/);
  expect(doc.props.text).toContain('## 1. Executive Summary');

  // a technical diagram: shapes and connectors on a whiteboard (bring Templates back above the Doc)
  await say(page, 'open templates');
  await page.getByTestId('window-templates').getByTestId('tpl-search').fill('process flowchart');
  await page.getByTestId('window-templates').locator('[data-id="tech-flowchart"]').dblclick();
  await expect.poll(async () => (await byKind(page, 'whiteboard')).length).toBe(1);
  const wb = page.getByTestId('window-whiteboard');
  await expect(wb.getByTestId('wb-status')).toContainText(/\d+ shapes, \d+ connectors/);
  const d = (await byKind(page, 'whiteboard'))[0].props.diagram;
  expect(d.nodes.length).toBeGreaterThan(4);
  // rename the first shape by double-clicking it (same fit as the canvas: lib/diagram.js). Measured
  // once the window has materialised; under load the board may still glide to the new window, so
  // the point is recomputed and the double-click retried until the label editor opens
  await settled(page);
  const label = wb.getByTestId('wb-label');
  await expect(async () => {
  const p = await page.evaluate(async () => {
    const c = document.querySelector('[data-testid="window-whiteboard"] [data-testid="wb-canvas"]');
    const w = window.__omni.state().windows.find((x) => x.kind === 'whiteboard');
    const nodes = w.props.diagram.nodes;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const S = { box: [150, 54], process: [150, 54], decision: [130, 76], terminator: [140, 46], io: [150, 52], store: [140, 58], wide: [260, 54], component: [160, 60], interface: [120, 44], actor: [90, 78], lifeline: [120, 48], message: [150, 40], entity: [150, 70] };
    for (const n of nodes) {
      const [nw, nh] = S[n.shape] || S.box;
      x0 = Math.min(x0, n.x - nw / 2); x1 = Math.max(x1, n.x + nw / 2); y0 = Math.min(y0, n.y - nh / 2); y1 = Math.max(y1, n.y + nh / 2);
    }
    const W = c.clientWidth, H = c.clientHeight, m = 24;
    const k = Math.min(1, (W - 2 * m) / (x1 - x0), (H - 2 * m) / (y1 - y0));
    const r = c.getBoundingClientRect();
    return { x: r.left + W / 2 - ((x0 + x1) / 2) * k + nodes[0].x * k, y: r.top + H / 2 - ((y0 + y1) / 2) * k + nodes[0].y * k };
  });
  await page.mouse.dblclick(p.x, p.y);
  await expect(label).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15000 });
  await label.fill('Request arrives');
  await label.press('Enter');
  await expect.poll(async () => (await byKind(page, 'whiteboard'))[0].props.diagram.nodes[0].label).toBe('Request arrives');
});

test('stack view: apps in one vertical, full-width column by category; fewer icons; back to the board', async ({ page }) => {
  await run(page, 'new document');
  await run(page, 'open notepad');
  await run(page, 'new whiteboard');
  await say(page, 'stack view');
  await expect(page.getByTestId('stack-view')).toBeVisible();
  await expect(page.getByTestId('board')).toHaveCount(0);
  await expect(page.getByTestId('stack-section-office')).toBeVisible();
  await expect(page.getByTestId('stack-section-create')).toBeVisible();
  // full width: the stacked window spans the screen
  const vw = page.viewportSize().width;
  // (measured once the window has finished materialising in)
  await expect.poll(async () => (await page.getByTestId('window-doc').boundingBox()).width).toBeGreaterThan(vw - 40);
  // the lean top bar: snap and palette move into the menu
  await expect(page.getByTestId('toggle-snap')).toHaveCount(0);
  await expect(page.getByTestId('open-palette')).toHaveCount(0);
  // one category only
  await say(page, 'show create apps');
  await expect(page.getByTestId('stack-section-office')).toHaveCount(0);
  await expect(page.getByTestId('window-whiteboard')).toBeVisible();
  await page.getByTestId('stack-cat-all').click();
  await expect(page.getByTestId('stack-section-office')).toBeVisible();
  // the menu switches back
  await page.getByTestId('menu').click();
  await page.getByTestId('menu-view-board').click();
  await expect(page.getByTestId('board')).toBeVisible();
  expect((await state(page)).settings.layout).toBe('board');
});

test('voice clean-up: clear everything (undoable), close others, reset only after confirm', async ({ page }) => {
  await run(page, 'new document');
  await run(page, 'open notepad');
  await run(page, 'new sheet');
  await say(page, 'close others');
  await expect.poll(async () => (await state(page)).windows.length).toBe(1);
  await say(page, 'undo');
  await expect.poll(async () => (await state(page)).windows.length).toBe(3);
  await say(page, 'clear everything');
  await expect.poll(async () => (await state(page)).windows.length).toBe(0);
  await say(page, 'undo');
  await expect.poll(async () => (await state(page)).windows.length).toBe(3);
  // reset asks first
  await say(page, 'reset');
  expect((await state(page)).windows.length).toBe(3);
  await say(page, 'confirm reset');
  await expect.poll(async () => (await state(page)).windows.length).toBe(0);
  // a confirm without a reset first does nothing
  await run(page, 'new document');
  await say(page, 'confirm reset');
  expect((await state(page)).windows.length).toBe(1);
});

test('Kaggle: start a notebook from a starter, edit cells, download .ipynb and .py; pages by voice', async ({ page }) => {
  await say(page, 'new kaggle notebook');
  const k = page.getByTestId('window-kaggle');
  await expect(k).toBeVisible();
  await expect(k.getByTestId('kg-notebooks')).toBeVisible();
  await k.getByTestId('kg-starter-baseline').click();
  await expect(k.getByTestId('kg-cell').first()).toBeVisible();
  const n = await k.getByTestId('kg-cell').count();
  expect(n).toBeGreaterThan(2);
  await k.getByTestId('kg-cell').nth(1).fill("TARGET = 'Survived'\nprint(TARGET)");
  await expect(k.getByTestId('kg-push')).toBeDisabled(); // no token yet
  const nb = await download(page, () => k.getByTestId('kg-dl-ipynb').click());
  expect(nb.name.endsWith('.ipynb')).toBe(true);
  const json = JSON.parse(nb.bytes.toString('utf8'));
  expect(json.nbformat).toBe(4);
  expect(json.cells.length).toBe(n);
  expect(json.cells[1].source.join('')).toContain("TARGET = 'Survived'");
  const py = await download(page, () => k.getByTestId('kg-dl-py').click());
  expect(py.bytes.toString('utf8')).toMatch(/^# %% \[markdown\]/);
  // pages
  await say(page, 'kaggle competitions');
  await expect(k.getByTestId('kg-competitions')).toBeVisible();
  await k.getByTestId('kg-page-account').click();
  await k.getByTestId('kg-user').fill('ann');
  await k.getByTestId('kg-token').fill('KGAT_test_token');
  await k.getByTestId('kg-save').click();
  await expect(k.getByTestId('kg-who')).toContainText('ann');
  // the token never goes into the saved workspace
  const saved = await page.evaluate(() => localStorage.getItem('omni.workspace.v1') || '');
  expect(saved).not.toContain('KGAT_test_token');
  await k.getByTestId('kg-page-notebooks').click();
  await expect(k.getByTestId('kg-push')).toBeEnabled();
  // ...but it stays on this device: still there after closing and reopening the app
  await expect(k.getByTestId('kg-page-account')).toBeVisible();
  await page.goto('/?nosw&fakehands'); // without ?fresh, which clears storage
  await page.getByTestId('punch-it').click();
  await say(page, 'open kaggle');
  const k2 = page.getByTestId('window-kaggle');
  await k2.getByTestId('kg-page-account').click();
  await expect(k2.getByTestId('kg-remember')).toBeChecked();
  await expect(k2.getByText(/saved: KGAT_t…oken/)).toBeVisible();
  await expect(k2.getByTestId('kg-user')).toHaveValue('ann');
});

test('AI component: purpose, intent and outcome are part of the component', async ({ page }) => {
  await run(page, 'open ai studio');
  const s = page.getByTestId('window-aistudio');
  await expect(s).toBeVisible();
  await s.getByTestId('studio-components').click();
  await s.getByTestId('comp-new').click();
  await s.getByTestId('comp-name').fill('Investor updates');
  await s.getByTestId('comp-purpose').fill('Prepare investor updates from the board');
  await s.getByTestId('comp-intent').fill('Summarise this month');
  await s.getByTestId('comp-outcome').fill('One page with 3 KPIs');
  await s.getByTestId('comp-save').click();
  const c = await page.evaluate(() => window.__omni.state().aiComponents.find((x) => x.name === 'Investor updates'));
  expect(c).toMatchObject({ purpose: 'Prepare investor updates from the board', intent: 'Summarise this month', outcome: 'One page with 3 KPIs' });
});
