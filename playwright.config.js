// End-to-end tests: the real API (Render build) + the built web app in its editions, on
//   web    desktop Chromium (Chrome / Edge, the Netlify + Render web app)
//   lite   desktop Chromium against the lite edition
//   phone  Android phone (Pixel 7, Chromium: the engine of Android Chrome and the Android app's WebView)
//   iphone iPhone 15 (WebKit: the engine of Safari and the iOS app's WKWebView)
//   ipad   iPad Pro 11 (WebKit)
// Functional specs run on every device. Performance specs (perf.spec.js) run in their own
// perf-* projects, one worker, so parallel tests cannot distort the frame rates:
//   npm run test:e2e    functional, all devices  -> e2e-results.json
//   npm run test:perf   performance, all devices -> e2e-perf-results.json + e2e-perf.json
//   npm run test:report writes docs/test-results.md and docs/quality-performance.md
import { defineConfig, devices } from '@playwright/test';
import { tmpdir } from 'node:os';
import path from 'node:path';

const API = 'http://127.0.0.1:8787';
const WEB = 'http://127.0.0.1:4173';
const LITE = 'http://127.0.0.1:4174';
const OMNISTACK = 'http://127.0.0.1:8790';
const OMNISTACK_KEY = 'omni_e2e_test';

const DEVICES = {
  web: { ...devices['Desktop Chrome'] },
  phone: { ...devices['Pixel 7'] },
  iphone: { ...devices['iPhone 15'] },
  ipad: { ...devices['iPad Pro 11'] },
};

const functional = [
  { name: 'web', use: { ...DEVICES.web, baseURL: WEB }, testIgnore: /(lite|mobile|perf|zz-.*)\.spec/ },
  { name: 'lite', use: { ...DEVICES.web, baseURL: LITE }, testMatch: /lite\.spec/ },
  ...['phone', 'iphone', 'ipad'].map((d) => ({ name: d, use: { ...DEVICES[d], baseURL: WEB }, testIgnore: /(lite|perf|zz-.*)\.spec/ })),
];
const perf = ['web', 'phone', 'iphone', 'ipad'].map((d) => ({ name: `perf-${d}`, use: { ...DEVICES[d], baseURL: WEB }, testMatch: /perf\.spec/ }));
// the screenshots in docs/screenshots/ (npm run docs:shots)
const shots = [
  { name: 'shots-web', use: { ...DEVICES.web, viewport: { width: 1440, height: 900 }, baseURL: WEB }, testMatch: /zz-screenshots\.spec/ },
  { name: 'shots-phone', use: { ...DEVICES.phone, baseURL: WEB }, testMatch: /zz-screenshots\.spec/ },
];
// a performance run (--project=perf-*) gets one worker and its own results file
const perfRun = process.argv.some((a) => /perf-/.test(a));

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: process.env.E2E_WORKERS ? Number(process.env.E2E_WORKERS) : perfRun ? 1 : 2,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: process.env.E2E_JSON || (perfRun ? 'e2e-perf-results.json' : 'e2e-results.json') }]],
  use: {
    trace: 'retain-on-failure',
    acceptDownloads: true,
  },
  projects: [...functional, ...perf, ...shots],
  webServer: [
    {
      // a stand-in for the Kaggle Omnistack notebook: same REST contract, canned answers
      command: `node apps/api/src/omnistack/mock.js --port 8790 --key ${OMNISTACK_KEY}`,
      url: `${OMNISTACK}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'node apps/api/src/server.js',
      url: `${API}/api/health`,
      env: { PORT: '8787', DATA_DIR: path.join(tmpdir(), 'omni-e2e-data'), CORS_ORIGIN: '*', RATE_LIMIT: '5000', OMNISTACK_URL: OMNISTACK, OMNISTACK_KEY, WEB_ENABLED: 'false' },
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'npm run build -w @omni/web && npx vite preview apps/web --port 4173 --strictPort --host 127.0.0.1',
      url: WEB,
      env: { VITE_EDITION: 'server', VITE_API_URL: API },
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: 'npm run build -w @omni/web && npx vite preview apps/web --outDir dist-lite --port 4174 --strictPort --host 127.0.0.1',
      url: LITE,
      env: { VITE_EDITION: 'lite' },
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
