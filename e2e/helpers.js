import { expect } from '@playwright/test';
import { syntheticHand, pinchPoint } from '../packages/hands-voice/src/index.js';
import { readFile } from 'node:fs/promises';

/** Fresh workspace, no service worker, synthetic hands instead of a camera. */
// packs: 'all' (default, every feature on as before packs existed) or 'none' (the minimal app)
export async function open(page, { launch = true, query = '', packs = 'all' } = {}) {
  await page.goto(`/?fresh&nosw&fakehands&packs=${packs}${query}`);
  await expect(page.getByTestId('launch')).toBeVisible();
  if (launch) {
    await page.getByTestId('punch-it').click();
    await expect(page.getByTestId('shell')).toBeVisible();
  }
}

export const run = (page, text, source = 'keyboard') => page.evaluate(([t, s]) => window.__omni.run(t, s), [text, source]);
export const say = (page, text) => page.evaluate((t) => window.__omni.say(t), text);
export const state = (page) => page.evaluate(() => {
  const s = window.__omni.state();
  return { windows: s.windows, camera: s.camera, settings: s.settings, meetings: s.meetings, tasks: s.tasks, twin: s.twin, log: s.log, cloud: s.cloud, fullscreenId: s.fullscreenId, focusId: s.focusId, pages: s.pages, screens: s.screens, screenId: s.screenId };
});

/** Wait for a download and return {name, bytes}. */
export async function download(page, action) {
  const [d] = await Promise.all([page.waitForEvent('download'), action()]);
  const p = await d.path();
  return { name: d.suggestedFilename(), bytes: await readFile(p) };
}

/** Landmarks of a hand whose cursor lands on screen point (sx, sy) of a W x H viewport. */
export function handAt(pose, sx, sy, W, H, size = 0.18, shape = null) {
  const zone = { x0: 0.04, x1: 0.96, y0: 0.04, y1: 0.96 }; // ComfortModel's rested zone
  const rx = zone.x0 + (sx / W) * (zone.x1 - zone.x0);
  const ry = zone.y0 + (sy / H) * (zone.y1 - zone.y0);
  const base = syntheticHand(pose, { x: 0.5, y: 0.5, size });
  const pp = pinchPoint(base, true);
  const ox = 1 - pp.x - 0.5;
  const oy = pp.y - 0.5;
  const lm = syntheticHand(pose, { x: 1 - rx - ox, y: ry - oy, size, shape });
  // a camera frame is W:H, and the app undoes that (x · aspect): draw the hand narrower by the same
  // factor so its true shape reaches the classifier (as a real hand in a real frame does)
  const k = H / W;
  const cx = 1 - rx;
  return lm.map((p) => ({ ...p, x: cx + (p.x - cx) * k }));
}

/** Feed frames to the hands controller: list of [{pose, x, y}] per frame, 33 ms apart. */
let clock = 1000;
export async function hands(page, frames) {
  const t0 = clock;
  clock += frames.length * 33 + 500;
  const vp = page.viewportSize();
  const data = frames.map((f) => (Array.isArray(f) ? f : [f]).map((h, i) => ({ landmarks: handAt(h.pose, h.x, h.y, vp.width, vp.height, h.size, h.shape), handedness: h.hand || (i ? 'Left' : 'Right') })));
  await page.evaluate(
    async ([d, t]) => {
      // the controller re-initialises when its settings change: wait for its hook to be back
      const ready = async () => {
        for (let k = 0; typeof window.__omniHands !== 'function' && k < 500; k++) await new Promise((r) => setTimeout(r, 10));
      };
      for (let i = 0; i < d.length; i++) {
        await ready();
        window.__omniHands(d[i], t + i * 33);
        await new Promise((r) => setTimeout(r, 4));
      }
    },
    [data, t0],
  );
}

export const hold = (pose, x, y, n) => Array.from({ length: n }, () => ({ pose, x, y }));

/** Wait until no CSS transition or animation is still moving (e.g. the apps menu sliding in). */
export async function settled(page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming?.().iterations === Infinity), null, { timeout: 5000 });
}
