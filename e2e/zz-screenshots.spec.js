import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { open, run, say, settled } from './helpers.js';

// The screenshots in docs/screenshots/ (used by docs/how-to-use.md and the feature guides).
// Not a functional test: run `npm run docs:shots` after a visible change, then `npm run build:docs`.
// Projects shots-web (1440 x 900) and shots-phone (Pixel 7). Omnistack answers come from the mock.

const DIR = 'docs/screenshots';
mkdirSync(DIR, { recursive: true });
const dev = () => (test.info().project.name.endsWith('phone') ? 'phone' : 'desktop');
const shot = (target, name) => target.screenshot({ path: `${DIR}/${name}-${dev()}.jpg`, type: 'jpeg', quality: 82, animations: 'disabled' });

// Chromium's fake camera for Live view
test.use({
  launchOptions: async ({ launchOptions }, use) => use({ ...launchOptions, args: [...(launchOptions.args || []), '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }),
});
test.beforeEach(async ({ context }) => context.grantPermissions(['camera', 'microphone']));

const win = (page, kind) => page.getByTestId(`window-${kind}`);
async function front(page, kind) {
  await page.evaluate((k) => {
    const w = window.__omni.state().windows.find((x) => x.kind === k);
    if (w) window.__omni.dispatch({ type: 'focus', id: w.id });
  }, kind);
}

test('launch and board', async ({ page }) => {
  await open(page, { launch: false });
  await page.waitForTimeout(600);
  await shot(page, '01-launch');
  await page.getByTestId('punch-it').click();
  await expect(page.getByTestId('shell')).toBeVisible();
  await say(page, 'open notes');
  await say(page, 'add task review the launch plan');
  await say(page, 'add task call the supplier');
  await say(page, 'open tasks');
  await say(page, 'open calendar');
  // side by side (arranging is a hands / keyboard action), then wait for the notices to fade
  await run(page, 'arrange grid');
  await run(page, 'fit');
  await settled(page);
  await page.waitForTimeout(4500);
  await shot(page, '02-board');
  await page.getByTestId('open-palette').click();
  await page.getByTestId('palette-input').fill('open');
  await page.waitForTimeout(300);
  await shot(page, '03-command-palette');
});

test('omnistack connection and help', async ({ page }) => {
  await open(page);
  await say(page, 'open ai studio');
  await expect(win(page, 'aistudio')).toBeVisible();
  await win(page, 'aistudio').getByTestId('omnistack-url').fill('https://your-tunnel.ngrok-free.app');
  await shot(win(page, 'aistudio'), '10-omnistack-keys');
  await say(page, 'omnistack help');
  await expect(page.getByTestId('lesson-steps').first()).toBeVisible();
  await shot(win(page, 'assistant'), '11-omnistack-help');
});

test('key setup and the REST API console', async ({ page }) => {
  await open(page);
  await say(page, 'open ai studio');
  const studio = win(page, 'aistudio');
  await expect(studio).toBeVisible();
  const ks = studio.getByTestId('key-setup');
  // the test Omnistack and its admin key (playwright.config.js starts it)
  await ks.getByTestId('ks-url').fill('http://127.0.0.1:8790');
  await ks.getByText('No omni_… key yet?').click();
  await ks.getByTestId('ks-admin').fill('admin_test_key_123456');
  await ks.getByTestId('ks-mint').click();
  await expect(ks.getByTestId('ks-omni-msg')).toContainText('New key', { timeout: 20_000 });
  await ks.getByTestId('ks-name').fill('my laptop');
  await ks.getByTestId('ks-save').click();
  await expect(ks.getByTestId('ks-made')).toBeVisible({ timeout: 20_000 });
  await shot(studio, '14-key-setup');
  await say(page, 'omnistack api');
  await expect(studio.getByTestId('api-console')).toBeVisible();
  await studio.getByTestId('api-endpoint').selectOption('text');
  await studio.getByTestId('api-send').click();
  await expect(studio.getByTestId('api-status')).toContainText('200', { timeout: 20_000 });
  await shot(studio, '13-rest-api-console');
});

test('ai chat and agents', async ({ page }) => {
  await open(page);
  await say(page, 'ask ai plan my week around the launch');
  const chat = win(page, 'ai');
  await expect(chat.getByTestId('ai-chat')).toContainText('Omnistack (mock)', { timeout: 20_000 });
  await shot(chat, '12-ai-chat');
});

test('voice mode', async ({ page }) => {
  await open(page);
  await say(page, 'voice mode');
  const vm = win(page, 'voicemode');
  await expect(vm).toBeVisible();
  await vm.getByTestId('vm-speak').click();
  await vm.getByTestId('vm-input').fill('what should I pack for a trip to the coast');
  await vm.getByTestId('vm-input').press('Enter');
  await expect(vm.getByTestId('vm-ai').first()).toBeVisible({ timeout: 20_000 });
  await vm.getByTestId('vm-input').fill('draw me a picture of a lighthouse');
  await vm.getByTestId('vm-input').press('Enter');
  await expect(vm.getByTestId('vm-img')).toBeVisible({ timeout: 20_000 });
  await shot(vm, '20-voice-mode');
});

test('sign talk', async ({ page }) => {
  await open(page);
  await say(page, 'open notes');
  await say(page, 'sign talk');
  const st = win(page, 'signtalk');
  await expect(st).toBeVisible();
  await st.getByTestId('st-speak').click();
  await st.getByTestId('st-sign-open').click();
  await st.getByTestId('st-sign-peace').click();
  await expect(st.getByTestId('st-draft')).toContainText('thank you');
  await shot(st, '30-sign-talk-draft');
  await st.getByTestId('st-swipe-up').click();
  await expect(st.getByTestId('st-message')).toHaveCount(1, { timeout: 20_000 });
  await st.getByTestId('st-mode').click();
  await st.getByTestId('st-sign-fist').click();
  await expect(st.getByTestId('st-pending')).toBeVisible();
  await shot(st, '31-sign-talk-action');
});

test('live view', async ({ page }) => {
  await open(page);
  await say(page, 'what am i looking at');
  const lv = win(page, 'liveview');
  await expect(lv.getByTestId('lv-answer').first()).toBeVisible({ timeout: 25_000 });
  await shot(lv, '40-live-view');
});

test('glasses mode', async ({ page }) => {
  await page.goto('/?fresh&nosw&fakehands&packs=all&hud=1');
  await expect(page.getByTestId('hud-bar')).toBeVisible();
  await say(page, 'voice mode');
  await page.waitForTimeout(600);
  await shot(page, '41-glasses-mode');
});

test('connectors: discover and approve', async ({ page }) => {
  // example answers from the Omni API, so the picture does not depend on the internet
  await page.route('**/api/discover**', (r) =>
    r.fulfill({
      json: {
        q: 'weather',
        candidates: [
          { kind: 'mcp', url: 'https://mcp.weather.example.com/mcp', name: 'Example weather', description: 'Forecasts and alerts', version: '2025-06-18', tools: ['get_forecast', 'get_alerts'], auth: 'none', source: 'registry' },
          { kind: 'utcp', url: 'https://api.example.com/.well-known/utcp.json', name: 'Example API', description: 'A UTCP manual with 3 HTTP tools', version: '1.0', tools: ['search', 'lookup', 'create_item'], auth: 'api_key', source: '/.well-known/utcp.json' },
        ],
      },
    }),
  );
  await open(page);
  await say(page, 'open ai studio');
  const studio = win(page, 'aistudio');
  await studio.getByTestId('studio-mcp').click();
  await studio.getByTestId('discover-q').fill('weather');
  await studio.getByTestId('discover-find').click();
  await expect(studio.getByTestId('discover-item')).toHaveCount(2);
  await studio.getByTestId('discover').scrollIntoViewIfNeeded();
  await shot(studio, '50-connectors-discover');
});

test('office and hands help', async ({ page }) => {
  await open(page);
  await say(page, 'open sheets');
  await page.waitForTimeout(400);
  await shot(win(page, 'sheet'), '60-sheets');
  await say(page, 'open assistant');
  await front(page, 'assistant');
  await win(page, 'assistant').getByTestId('as-tab-hands').click();
  await expect(page.getByTestId('gesture-guide').first()).toBeVisible();
  await shot(win(page, 'assistant'), '61-gesture-guide');
});
