import { test, expect } from '@playwright/test';
import { open, run, say, state, download } from './helpers.js';

test('lattice box: lock folds windows away, passcode unlock unfolds them on a lattice', async ({ page }) => {
  await open(page);
  await say(page, 'new sticky note');
  await say(page, 'open notepad');
  await say(page, 'new lattice box called vault');
  const box = page.getByTestId('window-lattice');
  await expect(box).toBeVisible();
  await box.getByTestId('lattice-setpass').fill('warp9');
  await box.getByTestId('lattice-lock').click();
  await expect(box.getByTestId('lattice-locked')).toBeVisible();
  await expect(page.getByTestId('window-sticky')).toHaveCount(0);
  await expect(page.getByTestId('window-note')).toHaveCount(0);
  expect((await state(page)).windows.filter((w) => w.boxed).length).toBe(2);

  // the hash is stored, never the passcode
  expect(JSON.stringify((await state(page)).windows)).not.toContain('warp9');
  await box.getByTestId('lattice-pass').fill('nope');
  await box.getByTestId('lattice-pass').press('Enter');
  await expect(box).toContainText('Wrong passcode');
  await box.getByTestId('lattice-pass').fill('warp9');
  await box.getByTestId('lattice-pass').press('Enter');
  await expect(page.getByTestId('window-sticky')).toBeVisible();
  await expect(page.getByTestId('window-note')).toBeVisible();
  // on a narrow phone the view frames the unfolded lattice: no window lands off screen
  await expect(page.getByTestId('window-sticky')).toBeInViewport({ ratio: 0.5 });
  await expect(page.getByTestId('window-note')).toBeInViewport({ ratio: 0.5 });
});

test('lattice finger key unlocks by tapping fingers in order; voice unlock is refused (hands only)', async ({ page }) => {
  await open(page);
  await say(page, 'open notepad');
  await say(page, 'new lattice box called keys');
  const box = page.getByTestId('window-lattice');
  await box.getByLabel('finger key').check();
  await box.getByTestId('lattice-lock').click();
  await expect(page.getByTestId('window-note')).toHaveCount(0);
  expect((await say(page, 'unlock box keys')).refused).toBe(true);
  await box.getByTestId('key-index').click();
  await box.getByTestId('key-ring').click(); // wrong: restart
  await expect(box).toContainText('Not the key');
  for (const f of ['index', 'middle', 'ring', 'pinky']) await box.getByTestId(`key-${f}`).click();
  await expect(page.getByTestId('window-note')).toBeVisible();
});

test('.omniws: export the whole app, import it into a fresh board; keys never exported', async ({ page, browser }) => {
  await open(page);
  await page.evaluate(() => localStorage.setItem('omni.ai.secrets.v1', JSON.stringify({ keys: { claude: 'sk-ant-SECRET-123' }, mcp: {} })));
  await say(page, 'new sticky note');
  await page.getByTestId('window-sticky').locator('textarea').fill('Rendezvous at 0900');
  await say(page, 'add task pack the gear');
  await say(page, 'schedule a review friday at 2');
  const { name, bytes } = await download(page, () => say(page, 'export workspace'));
  expect(name).toMatch(/\.omniws$/);
  const txt = bytes.toString();
  expect(txt).not.toContain('sk-ant-SECRET');
  const ws = JSON.parse(txt);
  expect(ws.format).toMatch(/omniws/i);

  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const p2 = await ctx.newPage();
  await open(p2);
  await p2.getByTestId('omniws-input').setInputFiles({ name, mimeType: 'application/json', buffer: bytes });
  await expect(p2.getByTestId('window-sticky').locator('textarea')).toHaveValue('Rendezvous at 0900');
  const s2 = await state(p2);
  expect(s2.tasks.map((t) => t.title)).toContain('pack the gear');
  expect(s2.meetings.length).toBe(1);
  await ctx.close();
});

test('cloud save + share link (server edition, real Render API)', async ({ page, browser }) => {
  await open(page);
  await say(page, 'new sticky note');
  await page.getByTestId('window-sticky').locator('textarea').fill('Shared bridge note');
  await page.waitForTimeout(300);
  await say(page, 'save');
  await expect.poll(async () => (await state(page)).cloud?.id).toBeTruthy();
  const id = (await state(page)).cloud.id;
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const p2 = await ctx.newPage();
  await p2.goto(`/?nosw&fakehands&fresh&ws=${id}`);
  await p2.getByTestId('punch-it').click();
  await expect(p2.getByTestId('window-sticky').locator('textarea')).toHaveValue('Shared bridge note');
  await ctx.close();
});

test('AI: the chat answers through Omnistack; a saved Omnistack URL and key are masked and never exported', async ({ page }) => {
  await open(page);
  await say(page, 'open ai studio');
  const studio = page.getByTestId('window-aistudio');
  await expect(studio).toBeVisible();
  // the API server has its own Omnistack settings (the e2e mock): the chat works with no key here
  await say(page, 'ask ai write a short poem about the stars');
  await expect(page.getByTestId('ai-chat')).toContainText('Omnistack (mock)', { timeout: 20_000 });
  // the chat opened on top of the studio: bring the studio forward, as a user would by tapping it
  await page.evaluate(() => window.__omni.dispatch({ type: 'focus', id: window.__omni.state().windows.find((w) => w.kind === 'aistudio').id }));
  await studio.getByTestId('omnistack-url').fill('https://e2e-tunnel.ngrok-free.app');
  await studio.getByTestId('key-omnistack').fill('omni_e2e_secret_ABCD');
  await studio.getByTestId('omnistack-save').click();
  await expect(studio.getByTestId('key-omnistack')).toHaveAttribute('placeholder', /saved omni_e…ABCD/);
  const { bytes } = await download(page, () => say(page, 'export workspace'));
  const txt = bytes.toString();
  expect(txt).not.toContain('omni_e2e_secret');
  expect(txt).not.toContain('e2e-tunnel');
});

test('AI component builder + MCP server list (URL only, token kept local)', async ({ page }) => {
  await open(page);
  await say(page, 'open ai studio');
  const studio = page.getByTestId('window-aistudio');
  await studio.getByTestId('studio-components').click();
  await studio.getByTestId('comp-new').click();
  await studio.getByTestId('comp-name').fill('Quartermaster');
  await studio.getByTestId('comp-save').click();
  await expect(studio).toContainText('Quartermaster');
  await studio.getByTestId('studio-mcp').click();
  await studio.getByTestId('mcp-url').fill('https://mcp.example.com/mcp');
  await studio.getByPlaceholder('bearer token (optional)').fill('tok-e2e-777');
  await studio.getByTestId('mcp-add').click();
  const s = await state(page);
  const { bytes } = await download(page, () => say(page, 'export workspace'));
  const txt = bytes.toString();
  expect(txt).toContain('mcp.example.com');
  expect(txt).not.toContain('tok-e2e-777');
  expect(txt).toContain('Quartermaster');
  expect(s.windows.some((w) => w.kind === 'aistudio')).toBe(true);
});
