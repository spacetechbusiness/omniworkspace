import { test, expect } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { synthAudio } from '../packages/hands-voice/src/index.js';
import { open, run, state, hands, hold } from './helpers.js';

// Finger snap end to end: Chromium's fake microphone plays a WAV file (looped), through
// getUserMedia -> AudioContext -> AnalyserNode -> SnapDetector -> the apps sidebar.
// WebKit has no fake audio input, so this runs on the Chromium projects (desktop and Android).

function wav(name, kinds) {
  const rate = 48000;
  const parts = kinds.map(([kind, opts]) => synthAudio(kind, { sampleRate: rate, ...opts }));
  const n = parts.reduce((a, p) => a + p.length, 0);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  let o = 44;
  for (const p of parts) for (const v of p) (buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), o), (o += 2));
  const dir = path.join(tmpdir(), 'omni-e2e-audio');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  writeFileSync(file, buf);
  return file;
}

// a snap every 2 s in a room with mains hum, and a voice talking with no snap at all
const SNAPS = wav('snaps.wav', [['realsnap', { ms: 2000, at: 900, hum: 0.03 }], ['realsnap', { ms: 2000, at: 900, hum: 0.03, seed: 9 }]]);
const TALK = wav('talk.wav', [['plosive', { ms: 2000, at: 200, hum: 0.03 }], ['speech', { ms: 2000, at: 0, hum: 0.03 }]]);
const micArgs = (file) => ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${file}`];

// a Chromium of its own per test, with that file as the microphone (same device settings as the project)
async function micPage(playwright, file) {
  const use = test.info().project.use;
  const browser = await playwright.chromium.launch({ args: micArgs(file) });
  const pick = ['viewport', 'deviceScaleFactor', 'isMobile', 'hasTouch', 'userAgent'];
  const ctx = await browser.newContext({ baseURL: use.baseURL, ...Object.fromEntries(pick.filter((k) => use[k] !== undefined).map((k) => [k, use[k]])) });
  return { page: await ctx.newPage(), close: () => browser.close() };
}

const snapsLogged = async (page) => (await state(page)).log.filter((l) => l.source === 'snap').length;

// no microphone at all: the camera sees the snap (every device)
test('finger snap seen by the camera opens and closes the apps sidebar, microphone off', async ({ page }) => {
  await open(page);
  await run(page, 'hands on');
  await page.waitForFunction(() => typeof window.__omniHands === 'function');
  expect((await state(page)).settings.snap).toBeFalsy(); // the microphone snap is off
  const dock = page.getByTestId('dock');
  await expect(dock).not.toHaveClass(/open/);
  const vp = page.viewportSize();
  const x = vp.width * 0.5;
  // above the apps menu: on phones it is a bottom sheet that would sit under a resting hand
  // (and a resting hand on a menu item is a dwell press, by design)
  const y = vp.height * 0.22;
  const snap = [...hold('open', x, y, 3), ...hold('snap-set', x, y, 4), ...hold('snap-release', x, y, 3), ...hold('open', x, y, 6)]; // shorter than a dwell: the open sidebar may be under the hand
  await hands(page, snap);
  await expect(dock).toHaveClass(/open/);
  await hands(page, snap);
  await expect(dock).not.toHaveClass(/open/);
  expect(await snapsLogged(page)).toBe(2);
  // a slow change between the same shapes is not a snap
  await hands(page, [...hold('snap-set', x, y, 4), ...hold('open', x, y, 12), ...hold('snap-release', x, y, 4), ...hold('open', x, y, 6)]);
  expect(await snapsLogged(page)).toBe(2);
  await expect(page.getByTestId('window-doc')).toHaveCount(0); // and nothing was pressed or opened
});

test.describe('finger snap from a real (fake) microphone', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only: fake audio capture');

  test('a snap opens the apps sidebar, the next one closes it', async ({ playwright }) => {
      const { page, close } = await micPage(playwright, SNAPS);
      await open(page);
      const dock = page.getByTestId('dock');
      await expect(dock).not.toHaveClass(/open/);
      await page.evaluate(() => window.__omni.dispatch({ type: 'settings', settings: { snap: true } }));
      await expect.poll(() => snapsLogged(page), { timeout: 15000 }).toBeGreaterThanOrEqual(1);
      await expect.poll(() => snapsLogged(page), { timeout: 15000 }).toBeGreaterThanOrEqual(2);
      // one toggle per snap: about one every 2 s, never a burst
      const n = await snapsLogged(page);
      await page.waitForTimeout(2500);
      expect((await snapsLogged(page)) - n).toBeLessThanOrEqual(2);
      await close();
  });

  test('speech with a hard "t" never counts as a snap', async ({ playwright }) => {
      const { page, close } = await micPage(playwright, TALK);
      await open(page);
      await page.evaluate(() => window.__omni.dispatch({ type: 'settings', settings: { snap: true } }));
      await page.waitForTimeout(9000); // two and a bit loops of the file
      expect(await snapsLogged(page)).toBe(0);
      await expect(page.getByTestId('dock')).not.toHaveClass(/open/);
      await close();
  });
});
