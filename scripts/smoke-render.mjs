#!/usr/bin/env node
/**
 * Smoke test of the Render service after `npm run build:render`: starts the server as Render does
 * (npm start, NODE_ENV=production) and checks that it serves the full app AND the API.
 *
 *   node scripts/smoke-render.mjs              start a local server on a free port and test it
 *   node scripts/smoke-render.mjs <base-url>   test a running deployment, e.g. https://x.onrender.com
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const remote = process.argv[2];
let base = remote?.replace(/\/+$/, '');
let child;
let dataDir;

if (!base) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  dataDir = mkdtempSync(path.join(tmpdir(), 'omni-smoke-'));
  const root = fileURLToPath(new URL('..', import.meta.url));
  child = spawn(process.platform === 'win32' ? 'npm start' : 'npm', process.platform === 'win32' ? [] : ['start'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), NODE_ENV: 'production', DATA_DIR: dataDir, CORS_ORIGIN: 'https://spacetechbusiness.github.io,https://*.netlify.app' },
    stdio: ['ignore', 'pipe', 'inherit'],
    shell: process.platform === 'win32',
    detached: process.platform !== 'win32', // own process group, so npm and node stop together
  });
  child.stdout.on('data', (d) => process.stdout.write(`  server: ${d}`));
  base = `http://127.0.0.1:${port}`;
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
};

async function waitUp(ms = remote ? 120000 : 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

try {
  check('server starts', await waitUp());

  const home = await fetch(`${base}/`);
  const html = await home.text();
  check('/ serves the web app', home.ok && /text\/html/.test(home.headers.get('content-type')) && html.includes('id="root"'), `${home.status} ${home.headers.get('content-type')}`);
  check('/ allows camera and microphone', /camera=\(self\)/.test(home.headers.get('permissions-policy') || ''));

  const deep = await fetch(`${base}/some/deep/link?ws=abc`);
  check('deep links get the app', deep.ok && (await deep.text()).includes('id="root"'), String(deep.status));

  const asset = html.match(/(?:src|href)="(\/assets\/[^"]+\.js)"/)?.[1];
  const a = asset ? await fetch(base + asset) : null;
  check('hashed assets served and cached', Boolean(a?.ok && /immutable/.test(a.headers.get('cache-control') || '')), asset || 'no /assets/ script in index.html');

  const sw = await fetch(`${base}/sw.js`);
  check('service worker revalidates', sw.ok && /no-cache/.test(sw.headers.get('cache-control') || ''), sw.headers.get('cache-control') || '');

  const missing = await fetch(`${base}/assets/missing-file.js`);
  check('missing files are 404, not the app', missing.status === 404, String(missing.status));

  const h = await fetch(`${base}/api/health`, { headers: { origin: 'https://spacetechbusiness.github.io' } });
  const hj = await h.json();
  check('/api/health', h.ok && hj.ok === true, JSON.stringify(hj));
  check('CORS allows GitHub Pages', h.headers.get('access-control-allow-origin') === 'https://spacetechbusiness.github.io');
  const n = await fetch(`${base}/api/health`, { headers: { origin: 'https://omniworkspace-demo.netlify.app' } });
  check('CORS allows *.netlify.app', n.headers.get('access-control-allow-origin') === 'https://omniworkspace-demo.netlify.app');

  const info = await (await fetch(`${base}/api`)).json();
  check('/api reports the web app', info.web === true, JSON.stringify(info));

  const created = await fetch(`${base}/api/workspaces`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ doc: { windows: [] } }) });
  const cj = await created.json();
  check('cloud save works', created.status === 201 && Boolean(cj.id && cj.token), String(created.status));

  const nope = await fetch(`${base}/api/nope`);
  check('unknown API routes are JSON 404', nope.status === 404 && /json/.test(nope.headers.get('content-type') || ''), String(nope.status));
} catch (e) {
  check('smoke run', false, e.message);
} finally {
  if (child) {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    else process.kill(-child.pid, 'SIGTERM');
  }
  if (dataDir) setTimeout(() => rmSync(dataDir, { recursive: true, force: true }), 500);
}

const failed = results.filter((x) => !x).length;
console.log(failed ? `\n${failed} of ${results.length} checks failed` : `\nall ${results.length} checks passed against ${base}`);
process.exitCode = failed ? 1 : 0;
