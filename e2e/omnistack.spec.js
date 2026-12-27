import { test, expect } from '@playwright/test';
import { open, say, state } from './helpers.js';

// Omnistack features against the mock Omnistack the config starts (same REST contract as the
// Kaggle notebook, canned answers). Runs on desktop, Android, iPhone and iPad profiles.

// Chromium's fake camera (a moving test pattern) for Live view; the flags are Chromium's only
test.use({
  launchOptions: async ({ launchOptions, browserName }, use) =>
    use(browserName === 'chromium' ? { ...launchOptions, args: [...(launchOptions.args || []), '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } : launchOptions),
});
test.beforeEach(async ({ context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['camera']);
});

test('voice to action: a sentence the rules miss is read by Omnistack and becomes a task', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.__omni.dispatch({ type: 'settings', settings: { voiceAction: true } }));
  await say(page, 'so yeah i really need to water the plants, thanks');
  // the rules read this sentence as dictation only; the task can only have come from Omnistack's lines
  await expect.poll(async () => (await state(page)).tasks.map((t) => t.title).join('|'), { timeout: 20_000 }).toContain('water the plants');
});

test('voice mode: a typed turn gets a text answer, and a picture when asked for one', async ({ page }) => {
  await open(page);
  await say(page, 'voice mode');
  const vm = page.getByTestId('window-voicemode');
  await expect(vm).toBeVisible();
  // speech off so the test does not wait for audio playback
  await vm.getByTestId('vm-speak').click();
  await vm.getByTestId('vm-input').fill('hello there');
  await vm.getByTestId('vm-input').press('Enter');
  await expect(vm.getByTestId('vm-user').first()).toContainText('hello there');
  await expect(vm.getByTestId('vm-ai').first()).toContainText('Omnistack (mock)', { timeout: 20_000 });
  await vm.getByTestId('vm-input').fill('draw me a picture of a comet');
  await vm.getByTestId('vm-input').press('Enter');
  await expect(vm.getByTestId('vm-img')).toBeVisible({ timeout: 20_000 });
});

test('sign talk: signs become a message; fist then thumbs-up deletes the target window', async ({ page }) => {
  await open(page);
  await say(page, 'open notes');
  await expect(page.getByTestId('window-note')).toBeVisible();
  await say(page, 'sign talk');
  const st = page.getByTestId('window-signtalk');
  await expect(st).toBeVisible();
  await st.getByTestId('st-speak').click(); // no speech in the test
  // message mode: "yes" then send
  await st.getByTestId('st-sign-thumbs-up').click();
  await expect(st.getByTestId('st-draft')).toContainText('yes');
  await st.getByTestId('st-swipe-up').click();
  await expect(st.getByTestId('st-message')).toHaveCount(1, { timeout: 20_000 });
  // action mode: ✊ asks, 👍 confirms, and the note (the last window focused) closes
  await st.getByTestId('st-mode').click();
  await expect(st.getByTestId('st-mode')).toContainText('Action mode');
  await expect(st.getByTestId('st-target')).toContainText(/note/i);
  await st.getByTestId('st-sign-fist').click();
  await expect(st.getByTestId('st-pending')).toBeVisible();
  await st.getByTestId('st-sign-thumbs-up').click();
  await expect(page.getByTestId('window-note')).toHaveCount(0);
});

test('glasses mode: ?hud=1 starts it, voice turns it off and on again', async ({ page }) => {
  await page.goto('/?fresh&nosw&fakehands&packs=all&hud=1');
  await expect(page.getByTestId('hud-bar')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/\bhud\b/);
  expect((await state(page)).settings.layout).toBe('stack');
  await say(page, 'exit glasses mode');
  await expect(page.getByTestId('hud-bar')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/\bhud\b/);
  await say(page, 'glasses mode');
  await expect(page.getByTestId('hud-bar')).toBeVisible();
  await page.getByTestId('hud-exit').click();
  await expect(page.getByTestId('hud-bar')).toHaveCount(0);
});

test('live view: "what am I looking at" opens it and Omnistack answers about the frame', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the fake camera is a Chromium flag');
  await open(page);
  await say(page, 'what am i looking at');
  const lv = page.getByTestId('window-liveview');
  await expect(lv).toBeVisible();
  await expect(lv.getByTestId('lv-answer').first()).toContainText('Omnistack (mock)', { timeout: 25_000 });
  // each answer shows how big the frame was and how long it took
  await expect(lv.getByTestId('lv-answer').first()).toContainText(/\d+ kB · \d+\.\d s/);
});

test('autonomous agents: voice turns them on and off; AI chat and AI Studio show it', async ({ page }) => {
  await open(page);
  await say(page, 'autonomous mode on');
  await expect.poll(async () => (await state(page)).settings.ai?.autonomy).toBe('auto');
  await say(page, 'ask ai what can you do');
  const chat = page.getByTestId('window-ai');
  await expect(chat).toBeVisible();
  await expect(chat.getByTestId('ai-autonomy')).toBeChecked();
  await say(page, 'autonomous mode off');
  await expect.poll(async () => (await state(page)).settings.ai?.autonomy).toBe('ask');
  await expect(chat.getByTestId('ai-autonomy')).not.toBeChecked();
});
