// One Render service for the full app: the API also serves a built web app, and CORS accepts
// wildcard origins for the copies on GitHub Pages and Netlify.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp, parseOrigins, findWebDir } from '../src/app.js';

let server;
let base;
let dir;

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'omni-web-'));
  const web = path.join(dir, 'web');
  await mkdir(path.join(web, 'assets'), { recursive: true });
  await writeFile(path.join(web, 'index.html'), '<!doctype html><div id="root"></div><script src="/assets/app-abc123.js"></script>');
  await writeFile(path.join(web, 'assets', 'app-abc123.js'), 'console.log(1)');
  await writeFile(path.join(web, 'sw.js'), '// sw');
  await writeFile(path.join(web, 'manifest.webmanifest'), '{}');
  const app = createApp({ dataDir: path.join(dir, 'data'), corsOrigins: 'https://spacetechbusiness.github.io, https://*.netlify.app', webDir: findWebDir([path.join(dir, 'none'), web]) });
  await new Promise((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((r) => server.close(r));
  await rm(dir, { recursive: true, force: true });
});

test('parseOrigins: any, exact and one-label wildcards', () => {
  assert.equal(parseOrigins('*'), '*');
  assert.equal(parseOrigins(''), '*');
  const o = parseOrigins('https://a.example/, https://*.netlify.app');
  assert.equal(o[0], 'https://a.example');
  assert.ok(o[1].test('https://omni-123.netlify.app'));
  assert.ok(!o[1].test('https://evil.com/.netlify.app'));
  assert.ok(!o[1].test('https://a.b.netlify.app'));
  assert.ok(!o[1].test('http://omni.netlify.app'));
});

test('serves the app at /, deep links and assets with the right caching', async () => {
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type'), /text\/html/);
  assert.match(await home.text(), /id="root"/);
  assert.equal(home.headers.get('cache-control'), 'no-cache');
  assert.match(home.headers.get('permissions-policy'), /camera=\(self\), microphone=\(self\)/);

  const deep = await fetch(`${base}/board/x?ws=abc`);
  assert.equal(deep.status, 200);
  assert.match(await deep.text(), /id="root"/);

  const asset = await fetch(`${base}/assets/app-abc123.js`);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('cache-control'), /immutable/);

  const sw = await fetch(`${base}/sw.js`);
  assert.equal(sw.headers.get('cache-control'), 'no-cache');
  assert.equal(sw.headers.get('service-worker-allowed'), '/');
  assert.match((await fetch(`${base}/manifest.webmanifest`)).headers.get('content-type'), /application\/manifest\+json/);

  assert.equal((await fetch(`${base}/assets/missing.js`)).status, 404);
  assert.equal((await fetch(`${base}/`, { method: 'POST' })).status, 404);
});

test('the API keeps working beside the app; CORS for Pages and Netlify', async () => {
  const info = await (await fetch(`${base}/api`)).json();
  assert.equal(info.web, true);
  const nope = await fetch(`${base}/api/nope`);
  assert.equal(nope.status, 404);
  assert.match(nope.headers.get('content-type'), /json/);
  assert.equal(nope.headers.get('cache-control'), 'no-store');

  const pages = await fetch(`${base}/api/health`, { headers: { origin: 'https://spacetechbusiness.github.io' } });
  assert.equal(pages.headers.get('access-control-allow-origin'), 'https://spacetechbusiness.github.io');
  const netlify = await fetch(`${base}/api/health`, { headers: { origin: 'https://omni-demo.netlify.app' } });
  assert.equal(netlify.headers.get('access-control-allow-origin'), 'https://omni-demo.netlify.app');
  const other = await fetch(`${base}/api/health`, { headers: { origin: 'https://elsewhere.example' } });
  assert.equal(other.headers.get('access-control-allow-origin'), null);
});

test('without a web app the root still describes the API', async () => {
  const app = createApp({ dataDir: path.join(dir, 'data2') });
  const s = await new Promise((r) => {
    const x = app.listen(0, () => r(x));
  });
  try {
    const r = await (await fetch(`http://127.0.0.1:${s.address().port}/`)).json();
    assert.equal(r.name, 'omniworkspace-api');
    assert.equal(r.web, false);
  } finally {
    await new Promise((r) => s.close(r));
  }
});
