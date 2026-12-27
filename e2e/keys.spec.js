import { test, expect } from '@playwright/test';
import { open, say } from './helpers.js';

// Key setup in AI Studio against the mock Omnistack the config starts (its admin key is the mock's
// default). The Kaggle steps need Kaggle itself; the API tests (apps/api/test/keys.test.js) cover
// them with a fake Kaggle.
const OMNISTACK = 'http://127.0.0.1:8790';
const ADMIN = 'admin_test_key_123456';

test('key setup: make an omni_ key with the admin key, seal it into a token, use it, revoke it', async ({ page }) => {
  await open(page);
  await say(page, 'open ai studio');
  const studio = page.getByTestId('window-aistudio');
  await expect(studio).toBeVisible();
  const ks = studio.getByTestId('key-setup');
  await expect(ks).toBeVisible();

  await ks.getByTestId('ks-url').fill(OMNISTACK);
  await ks.getByText('No omni_… key yet?').click();
  await ks.getByTestId('ks-admin').fill(ADMIN);
  await ks.getByTestId('ks-mint').click();
  await expect(ks.getByTestId('ks-omni-msg')).toContainText('New key omni_', { timeout: 20_000 });
  expect(await ks.getByTestId('ks-omni-key').inputValue()).toMatch(/^omni_[a-f0-9]{32}$/);
  expect(await ks.getByTestId('ks-admin').inputValue(), 'the admin key is cleared at once').toBe('');

  await ks.getByTestId('ks-name').fill('e2e device');
  await ks.getByTestId('ks-save').click();
  await expect(ks.getByTestId('ks-made')).toBeVisible({ timeout: 20_000 });
  expect(await ks.getByTestId('ks-token-value').inputValue()).toMatch(/^omt1\.[\w-]{40,}$/);
  await expect(ks.getByTestId('ks-current')).toContainText(OMNISTACK);
  await expect(ks.getByTestId('ks-current')).toContainText(/omni_.…/);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('omni.ai.secrets.v1') || '{}').keys || {});
  expect(saved.omniToken).toMatch(/^omt1\./);
  expect(saved.omnistack).toMatch(/^omni_/);

  // the app's Omnistack calls now carry the token
  await studio.getByTestId('omnistack-test').click();
  await expect(studio.getByTestId('omnistack-status')).toContainText('Connected', { timeout: 20_000 });

  await ks.getByTestId('ks-revoke').click();
  await expect(ks.getByTestId('ks-token-msg')).toContainText('revoked');
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('omni.ai.secrets.v1') || '{}').keys || {});
  expect(after.omniToken || '').toBe('');
});
