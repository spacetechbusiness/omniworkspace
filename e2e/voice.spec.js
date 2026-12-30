import { test, expect } from '@playwright/test';
import { open, state } from './helpers.js';

// Headless browsers have no speech service, so a stand-in recogniser plays the browser's part:
// sessions that end on their own, refused microphones, and spoken phrases.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const log = (window.__sr = { starts: 0, deny: false, inst: null });
    class FakeRecognition {
      constructor() {
        log.inst = this;
        this.on = false;
      }
      start() {
        if (this.on) throw new DOMException('already started', 'InvalidStateError');
        log.starts++;
        if (log.deny) {
          setTimeout(() => {
            this.onerror?.({ error: 'not-allowed' });
            this.onend?.();
          }, 5);
          return;
        }
        this.on = true;
        setTimeout(() => this.onstart?.(), 5);
      }
      stop() {
        if (!this.on) return;
        this.on = false;
        setTimeout(() => this.onend?.(), 5);
      }
      abort() {
        this.on = false;
      }
      // test helpers
      say(text) {
        const res = [{ transcript: text }];
        res.isFinal = true;
        this.onresult?.({ resultIndex: 0, results: [res] });
      }
      // live (not yet final) words, as the browser sends while someone is still speaking
      live(text) {
        const res = [{ transcript: text }];
        res.isFinal = false;
        this.onresult?.({ resultIndex: 0, results: [res] });
      }
      end() {
        this.on = false;
        this.onend?.();
      }
    }
    window.SpeechRecognition = FakeRecognition;
    window.webkitSpeechRecognition = FakeRecognition;
  });
});

const sr = (page) => page.evaluate(() => ({ starts: window.__sr.starts, on: !!window.__sr.inst?.on }));
const speak = (page, text) => page.evaluate((t) => window.__sr.inst.say(t), text);
/** The always-on choice as stored on this device. */
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('omni.workspace.v1') || '{}').settings?.voice);

test('voice always on: ∞ keeps listening through browser stops, is remembered, and "stop listening" ends it', async ({ page }) => {
  await open(page);
  const toggle = page.getByTestId('toggle-voice');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await sr(page)).on).toBe(true);
  await expect(page.getByTestId('comms')).toContainText('always listening');

  // the browser ends the session by itself (silence, network, time limit): it comes back
  const before = (await sr(page)).starts;
  await page.evaluate(() => window.__sr.inst.end());
  await expect.poll(async () => sr(page)).toEqual({ starts: before + 1, on: true });

  // hands-free commands, no key held
  await speak(page, 'new sticky note');
  await expect(page.getByTestId('window-sticky')).toBeVisible();

  // remembered on this device: a new visit starts listening again
  await expect.poll(() => saved(page)).toBe(true);
  await page.goto('/?nosw&fakehands');
  await expect.poll(async () => (await sr(page)).on).toBe(true);
  await page.getByTestId('punch-it').click();
  await expect(page.getByTestId('toggle-voice')).toHaveAttribute('aria-pressed', 'true');

  // off by voice
  await speak(page, 'stop listening');
  await expect(page.getByTestId('toggle-voice')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await sr(page)).on).toBe(false);
  expect((await state(page)).settings.voice).toBe(false);
});

test('voice always on: waits for a first click when the browser asks for one; a blocked microphone switches it off', async ({ page }) => {
  await open(page);
  await page.getByTestId('toggle-voice').click();
  await expect.poll(async () => (await sr(page)).on).toBe(true);
  await expect.poll(() => saved(page)).toBe(true);

  // next visit: the browser refuses until the user clicks (Safari, or no permission kept)
  await page.addInitScript(() => (window.__sr.deny = true));
  await page.goto('/?nosw&fakehands');
  await expect.poll(async () => (await sr(page)).starts).toBe(1);
  await page.evaluate(() => (window.__sr.deny = false));
  await page.getByTestId('punch-it').click();
  await expect.poll(async () => sr(page)).toEqual({ starts: 2, on: true });

  // a refusal right after the user switched it on is a real block: off, with a hint
  await page.getByTestId('toggle-voice').click();
  await expect(page.getByTestId('toggle-voice')).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => (window.__sr.deny = true));
  await page.getByTestId('toggle-voice').click();
  await expect(page.getByText(/microphone is blocked/)).toBeVisible();
  await expect(page.getByTestId('toggle-voice')).toHaveAttribute('aria-pressed', 'false');
});

test('camera and microphone: switched on at the launch bay, on inside the app, remembered next visit', async ({ page }) => {
  await open(page, { launch: false });
  const cam = page.getByTestId('launch-camera');
  const mic = page.getByTestId('launch-mic');
  await expect(cam).toHaveAttribute('aria-checked', 'false');
  await expect(mic).toHaveAttribute('aria-checked', 'false');
  await cam.click();
  await mic.click();
  await expect(cam).toHaveAttribute('aria-checked', 'true');
  await expect(mic).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('cam-preview')).toHaveCount(1); // camera running from the start (preview hidden on phones)
  await expect.poll(async () => (await sr(page)).on).toBe(true); // listening from the start
  // say it instead of clicking
  await speak(page, 'punch it');
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('toggle-hands')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('toggle-voice')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('menu').click();
  await expect(page.getByTestId('menu-camera')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('menu-mic')).toHaveAttribute('aria-checked', 'true');
  // next visit: both still on
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('omni.workspace.v1') || '{}').settings?.hands)).toBe(true);
  await page.goto('/?nosw&fakehands');
  await expect(page.getByTestId('launch-camera')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('launch-mic')).toHaveAttribute('aria-checked', 'true');
  // and off from inside the app
  await page.getByTestId('punch-it').click();
  await page.getByTestId('menu').click();
  await page.getByTestId('menu-camera').click();
  await expect(page.getByTestId('cam-preview')).toHaveCount(0);
});

test('fast voice: "punch it" runs from the live words, once; short commands too; content waits for the final words', async ({ page }) => {
  await open(page, { launch: false });
  await page.keyboard.down('Space'); // hold to talk
  await expect.poll(async () => (await sr(page)).on).toBe(true);
  // the live words settle: launch at once, before the browser marks the phrase final
  await page.evaluate(() => window.__sr.inst.live('okay punch it'));
  await expect(page.getByTestId('shell')).toBeVisible();
  await speak(page, 'okay punch it'); // the final words of the same phrase: not run again
  const launches = (await state(page)).log.filter((e) => e.intent === 'launch').length;
  expect(launches).toBe(1);
  // nobody filters voice by default: no "not run" notes
  expect((await state(page)).log.some((e) => e.refused)).toBe(false);
  // a short command from live words, once
  await page.evaluate(() => window.__sr.inst.live('open notes'));
  await expect(page.getByTestId('window-note')).toBeVisible();
  await speak(page, 'open notes');
  await page.waitForTimeout(300);
  expect((await state(page)).windows.filter((w) => w.kind === 'note').length).toBe(1);
  // something that takes content waits for the final words: "new document" may still get a name
  await page.evaluate(() => window.__sr.inst.live('new document'));
  await page.waitForTimeout(600);
  await expect(page.getByTestId('window-doc')).toHaveCount(0);
  await speak(page, 'new document');
  await expect(page.getByTestId('window-doc')).toHaveCount(1);
  await page.keyboard.up('Space');
});
