// Performance end-to-end: real browser engine, built app, per device (perf-web, perf-phone,
// perf-iphone, perf-ipad). Numbers go to e2e-perf.json keyed by device; docs/quality-performance.md
// is written from it (npm run test:report). Budgets are asserted so regressions fail.
//
// perf-phone runs Chromium with the CPU slowed 4x (a mid-range Android phone). The WebKit runs
// (iPhone, iPad) have no CPU throttle API, so they measure the engine on this machine's CPU.
// All runs are headless and rasterise in software: frame rates are lower than on a real GPU.
import { test, expect } from '@playwright/test';
import { readdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { open, run, say, state, hands } from './helpers.js';

const OUT = 'e2e-perf.json';
const CPU_SLOWDOWN = { 'perf-phone': 4 };
/** Time budgets scale with the device's CPU; frame-rate floors are per device class. */
const BUDGET = {
  'perf-web': { time: 1, fpsPan: 30, fpsFit: 24 },
  'perf-phone': { time: 4, fpsPan: 20, fpsFit: 15 },
  'perf-iphone': { time: 1.5, fpsPan: 24, fpsFit: 20 },
  'perf-ipad': { time: 1.5, fpsPan: 24, fpsFit: 20 },
};

const record = async (device, key, value) => {
  let all = {};
  try {
    all = JSON.parse(await readFile(OUT, 'utf8'));
  } catch {}
  all.devices ||= {};
  all.devices[device] = { ...(all.devices[device] || {}), [key]: value };
  all.at = new Date().toISOString();
  await writeFile(OUT, JSON.stringify(all, null, 2));
};

let sampleScale = 1; // 2 on WebKit (set per test)
/** Frames per second and the slow frames while `fn` runs in the page every 16 ms. */
const fps = (page, ms, fnSrc) =>
  page.evaluate(
    async ([ms, src]) => {
      const fn = new Function(`return (${src})`)();
      const stamps = [];
      let done = false;
      const tick = (t) => {
        stamps.push(t);
        if (!done) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      const t0 = performance.now();
      let i = 0;
      while (performance.now() - t0 < ms) {
        fn(i++);
        await new Promise((r) => setTimeout(r, 16));
      }
      done = true;
      const elapsed = performance.now() - t0;
      const gaps = stamps.slice(1).map((t, k) => t - stamps[k]).sort((a, b) => a - b);
      const q = (p) => (gaps.length ? +gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))].toFixed(1) : null);
      return { fps: +((stamps.length * 1000) / elapsed).toFixed(1), p95FrameMs: q(0.95), worstFrameMs: q(1), frames: stamps.length, updates: i };
    },
    [ms * sampleScale, fnSrc],
  );

let device;
let budget;
let lastDevice;
test.describe.configure({ mode: 'default' }); // in order (1 worker), but one miss does not hide the rest
test.beforeEach(async ({ page, browserName }, info) => {
  device = info.project.name;
  if (device !== lastDevice) ceiling = null; // never carry one device's ceiling into another
  lastDevice = device;
  sampleScale = browserName === 'webkit' ? 2 : 1;
  budget = BUDGET[device] || BUDGET['perf-web'];
  if (ceiling === null) {
    // a failed test restarts the worker: recover this device's measured ceiling from the file
    try {
      ceiling = JSON.parse(await readFile(OUT, 'utf8')).devices?.[device]?.engine?.referencePanFps ?? null;
    } catch {}
  }
  const rate = CPU_SLOWDOWN[device];
  if (rate && browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  }
});
const meta = (browserName, page) => ({ engine: browserName, viewport: page.viewportSize(), cpuSlowdown: CPU_SLOWDOWN[device] || 1 });

const rafRate = (page, ms = 1500) =>
  page.evaluate(async (ms) => {
    let n = 0;
    let go = true;
    const f = () => {
      n++;
      if (go) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
    await new Promise((r) => setTimeout(r, ms));
    go = false;
    return +((n * 1000) / ms).toFixed(1);
  }, ms);

// Reference pan: the cheapest possible moving board on this engine, a blank page with one
// screen-sized dot-grid layer slid every 16 ms. Playwright's WebKit on Windows has no GPU
// compositing, so it repaints that layer in software (a real iPhone/iPad composites it on the GPU).
// WebKit frame-rate floors are therefore a share of this measured ceiling, not absolute numbers.
// The app stacks three moving/composited full-screen layers (space, dot grid, world) over the
// reference's one, so in a software compositor it can reach about a third of the reference; the
// floor is a quarter. It exists to catch regressions such as a repaint-every-frame effect.
// WebKit delivers only a handful of frames per second here, so its samples run twice as long
// (one frame more or less must not decide a pass), the reference is re-measured right before each
// frame-rate check (same machine load), and the floor is 25% of it. Measured this way the healthy
// app runs at about 45-55% of the reference; the repaint-every-frame bug this suite caught ran at
// about 13%, so the floor sits clearly between the two.
let ceiling = null;
const WEBKIT_SHARE = 0.25;

/** The reference pan in a fresh page of the same context: a blank page sliding one grid layer. */
async function referencePan(context) {
  const p = await context.newPage();
  await p.setContent('<!doctype html><body style="margin:0;background:#04060f;overflow:hidden"><div id="g" style="position:absolute;left:0;top:0;width:calc(100% + 400px);height:calc(100% + 400px);will-change:transform"></div></body>');
  await p.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(120,170,255,0.3)';
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) g.fillRect(i * 64 + 32, j * 64 + 32, 2, 2);
    const el = document.getElementById('g');
    el.style.backgroundImage = `url(${c.toDataURL()})`;
    el.style.backgroundSize = '128px 128px';
  });
  const r = await fps(p, 1500, '(i) => { document.getElementById("g").style.transform = `translate3d(${-(i * 7) % 128}px, 0, 0)`; }');
  await p.close();
  return r.fps;
}
const floor = (kind, browserName) => (browserName === 'webkit' && ceiling ? +(ceiling * WEBKIT_SHARE).toFixed(1) : budget[kind]);

test('engine ceiling: blank page, reference pan, idle board (decor on), busy board (decor yields)', async ({ page }) => {
  await page.goto('/?nosw&fakehands');
  await page.setContent('<!doctype html><body style="margin:0;background:#04060f;overflow:hidden"><div id="g" style="position:absolute;left:0;top:0;width:calc(100% + 400px);height:calc(100% + 400px);will-change:transform"></div></body>');
  const blank = await rafRate(page);
  await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(120,170,255,0.3)';
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) g.fillRect(i * 64 + 32, j * 64 + 32, 2, 2);
    const el = document.getElementById('g');
    el.style.backgroundImage = `url(${c.toDataURL()})`;
    el.style.backgroundSize = '128px 128px';
  });
  const ref = await fps(page, 1500, '(i) => { document.getElementById("g").style.transform = `translate3d(${-(i * 7) % 128}px, 0, 0)`; }');
  await open(page);
  await page.waitForTimeout(1500); // past the launch's own activity, so decor is running
  const idle = await rafRate(page);
  const busy = await fps(page, 1500, '(i) => window.__omni.executor.run({ intent: "pan", dir: i % 2 ? "left" : "right" })');
  ceiling = ref.fps;
  await record(device, 'engine', { blankPageFps: blank, referencePanFps: ref.fps, idleBoardFps: idle, emptyBoardPanFps: busy.fps });
  expect(blank).toBeGreaterThan(20);
});

test('bundle sizes per edition (gzip)', async ({ browserName, page }) => {
  test.skip(device !== 'perf-web', 'same files for every device: measured once');
  const sizes = {};
  for (const [ed, dir] of [['server', 'dist'], ['client', 'dist-client'], ['lite', 'dist-lite']]) {
    const root = path.join('apps/web', dir, 'assets');
    let files;
    try {
      files = await readdir(root);
    } catch {
      continue;
    }
    const js = files.filter((f) => f.endsWith('.js'));
    let total = 0;
    let entry = 0;
    for (const f of js) {
      const gz = gzipSync(await readFile(path.join(root, f))).length;
      total += gz;
      if (/^index-.*\.js$/.test(f)) entry = gz;
    }
    const css = files.filter((f) => f.endsWith('.css'));
    const cssGz = (await Promise.all(css.map(async (f) => gzipSync(await readFile(path.join(root, f))).length))).reduce((a, b) => a + b, 0);
    sizes[ed] = { entryJsGzipKB: +(entry / 1024).toFixed(1), allJsGzipKB: +(total / 1024).toFixed(1), cssGzipKB: +(cssGz / 1024).toFixed(1), chunks: js.length };
  }
  await record(device, 'bundles', sizes);
  await record(device, 'meta', meta(browserName, page));
  expect(sizes.server.entryJsGzipKB).toBeLessThan(200);
});

test('launch: first paint, launch bay, PUNCH IT to interactive board', async ({ page, browserName }) => {
  const t0 = Date.now();
  await page.goto('/?fresh&nosw&fakehands&packs=all');
  await expect(page.getByTestId('punch-it')).toBeVisible();
  const bay = Date.now() - t0;
  const nav = await page.evaluate(async () => {
    const n = performance.getEntriesByType('navigation')[0];
    // the paint entry can land a moment after the bay is visible: wait for it (buffered), max 1 s
    const fcp =
      performance.getEntriesByName('first-contentful-paint')[0] ||
      (await new Promise((resolve) => {
        try {
          const po = new PerformanceObserver((l) => {
            const e = l.getEntriesByName('first-contentful-paint')[0];
            if (e) resolve(e);
          });
          po.observe({ type: 'paint', buffered: true });
        } catch {}
        setTimeout(() => resolve(null), 1000);
      }));
    return { domContentLoadedMs: Math.round(n.domContentLoadedEventEnd), loadMs: Math.round(n.loadEventEnd), fcpMs: fcp ? Math.round(fcp.startTime) : null };
  });
  const t1 = Date.now();
  await page.getByTestId('punch-it').click();
  await expect(page.getByTestId('board')).toBeVisible();
  const warp = Date.now() - t1;
  await record(device, 'meta', meta(browserName, page));
  await record(device, 'launch', { launchBayVisibleMs: bay, ...nav, punchItToBoardMs: warp, note: 'PUNCH IT includes the 1.1 s warp animation' });
  expect(nav.fcpMs ?? nav.domContentLoadedMs).toBeLessThan(2500 * budget.time);
});

test('command latency: typed/voice text -> parsed -> executed', async ({ page }) => {
  await open(page);
  const lat = await page.evaluate(async () => {
    const out = {};
    for (const t of ['new sticky note', 'open notepad', 'schedule a meeting with ana tomorrow at 3', 'add task file the logs', 'galaxy theme', 'universe theme']) {
      const a = performance.now();
      await window.__omni.say(t);
      out[t] = +(performance.now() - a).toFixed(2);
    }
    return out;
  });
  const max = Math.max(...Object.values(lat));
  await record(device, 'commandLatencyMs', { ...lat, max });
  expect(max).toBeLessThan(250 * budget.time);
});

test('virtual board: 500 windows; light-tile canvas at fit-all, only visible windows at 100%', async ({ page, context, browserName }) => {
  if (browserName === 'webkit') ceiling = await referencePan(context);
  await open(page);
  const t0 = Date.now();
  await page.evaluate(() => {
    for (let i = 0; i < 500; i++) window.__omni.executor.run({ intent: 'open', kind: i % 2 ? 'sticky' : 'note' });
  });
  await expect.poll(async () => (await state(page)).windows.length).toBe(500);
  const openMs = Date.now() - t0;
  await run(page, 'arrange grid');
  await page.waitForTimeout(900);
  // fit-all: every window is on screen, drawn as tiles on one canvas
  const fitZoom = (await state(page)).camera.zoom;
  const tiles = Number(await page.getByTestId('board-lod').getAttribute('data-tiles'));
  const tileMode = await page.getByTestId('board-lod').getAttribute('data-mode');
  const domAtFit = await page.locator('.win').count();
  // a brisk swipe: 24 px per 16 ms (~1,500 px/s), back and forth
  const SWIPE = '(i) => { const c = window.__omni.state().camera; window.__omni.dispatch({ type: "camera", camera: { x: c.x + (i % 60 < 30 ? 24 : -24) } }); }';
  const fitPan = await fps(page, 1500, SWIPE);
  // working view at 100%: the spatial index mounts only what is on screen
  await page.evaluate(() => window.__omni.dispatch({ type: 'camera', camera: { zoom: 1 } }));
  await page.waitForTimeout(400);
  const rendered = await page.locator('.win').count();
  const pan = await fps(page, 2000, SWIPE);
  const zoom = await fps(page, 1500, '(i) => window.__omni.executor.run({ intent: "zoom", dir: i % 2 ? "in" : "out" })');
  await record(device, 'virtualBoard', { windows: 500, open500Ms: openMs, fitAll: { zoom: +fitZoom.toFixed(3), canvasTiles: tiles, tileMode, domWindows: domAtFit, pan: fitPan }, at100: { domWindows: rendered, pan, zoom }, floors: { fitPanFps: floor('fpsFit', browserName), panFps: floor('fpsPan', browserName), referencePanFps: browserName === 'webkit' ? ceiling : null } });
  expect(tiles).toBeGreaterThan(300);
  expect(domAtFit).toBeLessThanOrEqual(1);
  expect(rendered).toBeLessThan(60);
  expect(fitPan.fps).toBeGreaterThan(floor('fpsFit', browserName));
  expect(pan.fps).toBeGreaterThan(floor('fpsPan', browserName));
});

test('data engine: encode 57,600-row demo, closed-form queries, virtual 10^12 rows, sheet scroll', async ({ page, context, browserName }) => {
  if (browserName === 'webkit') ceiling = await referencePan(context);
  await open(page);
  const t0 = Date.now();
  await say(page, 'load demo data');
  await expect(page.getByTestId('sheet-status')).toContainText('of 57,600', { timeout: 60_000 });
  const encodeMs = Date.now() - t0;
  const q = await page.evaluate(async () => {
    const out = {};
    for (const t of ['sum of revenue', 'average of revenue', 'median of revenue', 'max of temperature', 'p90 of revenue', 'group revenue by region', 'correlate revenue and units']) {
      const a = performance.now();
      await window.__omni.say(t);
      out[t] = +(performance.now() - a).toFixed(2);
    }
    return out;
  });
  const t1 = Date.now();
  await say(page, 'virtual AP 5 3 1e12');
  await expect(page.getByText(/1,000,000,000,000 rows/).first()).toBeVisible();
  const virtualMs = Date.now() - t1;
  const st = (await page.evaluate(() => Object.values(window.__omni.state().datasets)[0]?.stats)) || {};
  const scroll = await fps(page, 1500, '(i) => { const el = document.querySelector("[data-testid=sheet-body]"); el && el.dispatchEvent(new WheelEvent("wheel", { deltaY: 260, bubbles: true, cancelable: true })); }');
  await record(device, 'dataEngine', { demoRows: 57600, encodeAndOpenMs: encodeMs, rawBytes: st.rawBytes, ruleBytes: st.ruleBytes, ratio: st.ratio && +st.ratio.toFixed(1), queryMs: q, virtualTrillionRowsMs: virtualMs, sheetScroll: scroll, floors: { scrollFps: floor('fpsFit', browserName), queryMs: 300 * budget.time } });
  expect(Math.max(...Object.values(q))).toBeLessThan(300 * budget.time);
  expect(scroll.fps).toBeGreaterThan(floor('fpsFit', browserName));
});

test('hands pipeline: per-frame engine cost against the 30 fps camera budget', async ({ page }) => {
  await open(page);
  await run(page, 'hands on');
  await page.waitForFunction(() => typeof window.__omniHands === 'function');
  const t0 = Date.now();
  const frames = [];
  for (let i = 0; i < 150; i++) frames.push({ pose: 'open', x: 200 + Math.sin(i / 10) * 120, y: 400 + Math.cos(i / 13) * 150 });
  await hands(page, frames);
  const ms = Date.now() - t0;
  const perFrame = await page.evaluate(() => {
    const lm = Array.from({ length: 21 }, (_, k) => ({ x: 0.5 + k * 0.004, y: 0.5 + k * 0.006, z: 0 }));
    const a = performance.now();
    for (let i = 0; i < 300; i++) window.__omniHands([{ landmarks: lm.map((p) => ({ ...p, x: p.x + i * 0.0005 })), handedness: 'Right' }], 900000 + i * 33);
    return (performance.now() - a) / 300;
  });
  await record(device, 'hands', { frames: 150, wallMs: ms, perFrameMs: +perFrame.toFixed(3), budgetMs: 33.3 });
  expect(perFrame).toBeLessThan(8 * budget.time);
});

test('memory and long tasks during a busy session', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    window.__long = [];
    try {
      new PerformanceObserver((l) => window.__long.push(...l.getEntries().map((e) => e.duration))).observe({ type: 'longtask', buffered: true });
      window.__longSupported = true;
    } catch {
      window.__longSupported = false; // WebKit has no Long Tasks API
    }
  });
  for (const t of ['new document', 'new slides', 'new whiteboard', 'open calendar', 'open tasks', 'open my twin', 'new lattice box called perf']) await say(page, t);
  await say(page, 'load demo data');
  await expect(page.getByTestId('window-sheet')).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(800);
  const m = await page.evaluate(() => ({
    heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
    longTasks: window.__longSupported && PerformanceObserver.supportedEntryTypes?.includes('longtask') ? window.__long.length : null,
    longestTaskMs: window.__long.length ? Math.round(Math.max(...window.__long)) : 0,
    domNodes: document.getElementsByTagName('*').length,
  }));
  await record(device, 'session', m);
  if (m.heapMB !== null) expect(m.heapMB).toBeLessThan(250);
  expect(m.domNodes).toBeLessThan(15000);
});
