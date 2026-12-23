#!/usr/bin/env node
/**
 * Build the web app for one host:
 *
 *   node scripts/build-web.mjs render    full app served by the API service itself (same origin)
 *   node scripts/build-web.mjs netlify   full app on Netlify, using the Render API
 *   node scripts/build-web.mjs pages     full app on GitHub Pages (/omniworkspace/), using the Render API
 *   node scripts/build-web.mjs mobile    full app for the Android and iPhone apps (apps/mobile), using the Render API
 *
 * Every value can be overridden with the same environment variable (VITE_EDITION, VITE_API_URL,
 * VITE_BASE, VITE_OUT), e.g. in the Netlify UI or a workflow. OMNI_API_URL changes the Render API
 * address for netlify and pages without touching anything else.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RENDER_API = process.env.OMNI_API_URL || 'https://omniworkspace-f04j.onrender.com';

const TARGETS = {
  render: { VITE_EDITION: 'server', VITE_OUT: 'dist-render', VITE_BASE: '/', VITE_API_URL: 'same-origin' },
  netlify: { VITE_EDITION: 'server', VITE_OUT: 'dist-netlify', VITE_BASE: '/', VITE_API_URL: RENDER_API },
  pages: { VITE_EDITION: 'server', VITE_OUT: 'dist-pages', VITE_BASE: '/omniworkspace/', VITE_API_URL: RENDER_API },
  // the Android and iPhone apps (apps/mobile, Capacitor): the app ships inside, the API is Render's
  mobile: { VITE_EDITION: 'server', VITE_OUT: 'dist-mobile', VITE_BASE: '/', VITE_API_URL: RENDER_API },
};

const target = process.argv[2];
if (!TARGETS[target]) {
  console.error(`usage: node scripts/build-web.mjs <${Object.keys(TARGETS).join('|')}>`);
  process.exit(2);
}

const env = { ...process.env };
for (const [k, v] of Object.entries(TARGETS[target])) if (!env[k]) env[k] = v;
console.log(`building the web app for ${target}: edition=${env.VITE_EDITION} base=${env.VITE_BASE} api=${env.VITE_API_URL || '(none)'} -> apps/web/${env.VITE_OUT}`);

const root = fileURLToPath(new URL('..', import.meta.url));
// Windows runs npm through the shell (npm.cmd): pass one fixed command line there, no argument list
const r =
  process.platform === 'win32'
    ? spawnSync('npm run build -w @omni/web', { cwd: root, env, stdio: 'inherit', shell: true })
    : spawnSync('npm', ['run', 'build', '-w', '@omni/web'], { cwd: root, env, stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status ?? 1);

if (target === 'pages') {
  // GitHub Pages has no rewrites: serve the app for unknown paths, and skip Jekyll
  const out = new URL(`../apps/web/${env.VITE_OUT}/`, import.meta.url);
  copyFileSync(new URL('index.html', out), new URL('404.html', out));
  writeFileSync(new URL('.nojekyll', out), '');
}
