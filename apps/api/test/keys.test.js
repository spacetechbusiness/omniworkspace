// Key setup and sealed Omni tokens: Kaggle key -> Omnistack URL + key -> one omt1 token. A fake
// Kaggle API and the mock Omnistack stand in; no traffic leaves the machine.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { TokenSealer } from '../src/tokens.js';
import { findTunnelUrl, notebookRef, kaggleAuth } from '../src/kaggle.js';
import { findOmniKey } from '../src/keys.js';
import { createMockOmnistack } from '../src/omnistack/mock.js';

const TUNNEL = 'https://brave-otter-42.trycloudflare.com';
const GOOD = { username: 'owner', token: 'KGAT_good_token_0123456789' };
const LEGACY = { username: 'owner', key: '0123456789abcdef0123456789abcdef' };
const mock = createMockOmnistack({ key: 'omni_test', admin: 'admin_secret_ABCDEF' });
const kaggleSeen = [];

/** A fake api.kaggle.com: two notebooks; one prints the URL in its log, one writes url.txt. */
async function kaggleFetch(url, init = {}) {
  const u = new URL(url);
  if (u.hostname === 'storage.googleapis.com') return new Response(`OMNISTACK_URL=${TUNNEL}\n`);
  const auth = init.headers?.authorization || '';
  kaggleSeen.push({ path: u.pathname, auth });
  const ok = auth === `Bearer ${GOOD.token}` || auth === kaggleAuth(LEGACY);
  if (!ok) return new Response(JSON.stringify({ message: 'Unauthenticated' }), { status: 401 });
  const body = JSON.parse(init.body || '{}');
  const reply = (d) => new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json' } });
  if (u.pathname.endsWith('/ListKernels')) return reply({ kernels: [{ ref: 'owner/omnistack-2-rest-api', title: 'omnistack 2 rest api' }, { ref: 'owner/titanic', title: 'Titanic' }, { ref: 'owner/omnistack-files', title: 'Omnistack files' }] });
  if (u.pathname.endsWith('/GetKernelSessionStatus')) return reply({ status: 'COMPLETE' });
  if (u.pathname.endsWith('/ListKernelSessionOutput')) {
    if (body.kernelSlug === 'omnistack-2-rest-api') return reply({ files: [], log: JSON.stringify([{ data: 'starting\n' }, { data: `Your quick Tunnel has been created! Visit it at: ${TUNNEL}\n` }]) });
    if (body.kernelSlug === 'omnistack-files') return reply({ files: [{ fileName: 'tunnel_url.txt', url: 'https://storage.googleapis.com/kaggle-output/x?sig=1' }], log: '[]' });
    return reply({ files: [], log: '[]' });
  }
  return new Response('{}', { status: 404 });
}
/** The Omnistack side: an old tunnel URL is gone (Kaggle restarted the notebook). */
const omniFetch = (url, init) => (String(url).includes('old-gone') ? Promise.reject(new TypeError('fetch failed')) : mock.fetchImpl(url, init));
const resolve = async (host) => (host.endsWith('.trycloudflare.com') ? [{ address: '104.16.0.1' }] : [{ address: '10.0.0.7' }]);

let server;
let base;
let dir;
const sealer = new TokenSealer({ secret: 'test-secret-'.repeat(4) });

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'omni-keys-'));
  const app = createApp({ dataDir: dir, corsOrigins: '*', relayFetch: kaggleFetch, tokens: sealer, omnistack: { fetchImpl: omniFetch, resolve, env: {}, deadlineMs: 5000 } });
  await new Promise((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => {
  await new Promise((r) => server.close(r));
  await rm(dir, { recursive: true, force: true });
});

const post = (p, body, headers = {}) => fetch(`${base}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('sealed tokens: open only with this server\'s secret, untampered, unexpired, unrevoked', () => {
  let t = 1_000_000;
  const s = new TokenSealer({ secret: 'a-long-enough-secret-value', now: () => t });
  const { token, id } = s.seal({ sec: { kaggle: GOOD, omnistack: { url: TUNNEL, key: 'omni_SECRET_123456' } }, name: 'phone', days: 2 });
  assert.match(token, /^omt1\.[\w-]+$/);
  assert.ok(!Buffer.from(token.slice(5), 'base64url').toString('latin1').includes('SECRET'), 'sealed, not encoded');
  assert.equal(s.open(token).sec.omnistack.key, 'omni_SECRET_123456');
  assert.equal(s.open(token).name, 'phone');
  assert.equal(new TokenSealer({ secret: 'another-secret-value-here', now: () => t }).open(token), null, 'another server cannot open it');
  const flipped = token.slice(0, -2) + (token.at(-2) === 'A' ? 'B' : 'A') + token.at(-1);
  assert.equal(s.open(flipped), null, 'tampered');
  t += 3 * 86_400_000;
  assert.equal(s.open(token), null, 'expired');
  t = 1_000_000;
  s.revoke(id);
  assert.equal(s.open(token), null, 'revoked');
  assert.equal(new TokenSealer({ secret: '' }).persistent, false, 'no secret: tokens last until restart');
});

test('finding the tunnel URL in notebook output', () => {
  assert.equal(findTunnelUrl('a https://x-1.ngrok-free.app then https://y-2.trycloudflare.com/'), 'https://y-2.trycloudflare.com', 'the last one');
  assert.equal(findTunnelUrl(`https://a.trycloudflare.com\nOMNISTACK_URL="https://my.host.dev/"`), 'https://my.host.dev', 'an explicit OMNISTACK_URL wins');
  assert.equal(findTunnelUrl('no url here'), null);
  assert.equal(notebookRef('', 'owner'), 'owner/omnistack-2-rest-api');
  assert.equal(notebookRef('https://www.kaggle.com/code/someone/my-nb', 'owner'), 'someone/my-nb');
  assert.equal(findOmniKey({ data: { api_key: 'omni_abcdefgh12' } }), 'omni_abcdefgh12');
});

test('step 1: the Kaggle key is checked and Omnistack notebooks listed', async () => {
  const r = await post('/keys/kaggle/check', { kaggle: GOOD });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.deepEqual(j.omnistack.map((n) => n.ref), ['owner/omnistack-2-rest-api', 'owner/omnistack-files']);
  assert.equal(j.notebooks, 3);
  assert.equal((await post('/keys/kaggle/check', { kaggle: LEGACY })).status, 200, 'kaggle.json username + key work too');
  const bad = await post('/keys/kaggle/check', { kaggle: { username: 'owner', token: 'KGAT_wrong' } });
  assert.equal(bad.status, 401);
  assert.equal((await bad.json()).code, 'kaggle_refused');
  assert.equal((await post('/keys/kaggle/check', {})).status, 400);
});

test('step 2: the Omnistack URL is found through Kaggle (log or output file) and checked', async () => {
  const a = await (await post('/keys/omnistack/find', { kaggle: GOOD })).json();
  assert.equal(a.url, TUNNEL);
  assert.equal(a.foundIn, 'log');
  assert.equal(a.status, 'complete');
  assert.equal(a.health.status, 'ok', 'the found URL answers /health');
  const b = await (await post('/keys/omnistack/find', { kaggle: GOOD, notebook: 'owner/omnistack-files' })).json();
  assert.equal(b.url, TUNNEL);
  assert.equal(b.foundIn, 'file:tunnel_url.txt');
  const none = await (await post('/keys/omnistack/find', { kaggle: GOOD, notebook: 'owner/titanic' })).json();
  assert.equal(none.url, null);
  assert.match(none.hint, /paste/);
});

test('step 2: a new omni_ key is made with the admin key (never kept), and works', async () => {
  const wrong = await post('/keys/omnistack/mint', { url: TUNNEL, adminKey: 'nope' });
  assert.equal(wrong.status, 401);
  const lan = await post('/keys/omnistack/mint', { url: 'https://gpu.lan.example', adminKey: mock.admin });
  assert.equal(lan.status, 400, 'private hosts are refused');
  const r = await post('/keys/omnistack/mint', { url: TUNNEL, adminKey: mock.admin, name: 'my phone' });
  assert.equal(r.status, 201);
  const { key, masked } = await r.json();
  assert.match(key, /^omni_[a-f0-9]{32}$/);
  assert.match(masked, /^omni_.…/);
  const use = await post('/omnistack', { text: 'hello' }, { 'x-omnistack-url': TUNNEL, 'x-omnistack-key': key });
  assert.equal(use.status, 200);
});

test('step 3: one sealed token holds both keys; works on Omnistack and the Kaggle relay; revocable', async () => {
  const r = await post('/keys/token', { kaggle: GOOD, omnistack: { url: TUNNEL, key: 'omni_test' }, name: 'laptop', days: 7 });
  assert.equal(r.status, 201);
  const raw = await r.text();
  assert.ok(!raw.includes(GOOD.token) && !raw.includes('"omni_test"'), 'the answer never repeats a key');
  const t = JSON.parse(raw);
  assert.deepEqual(t.holds.kaggle, { username: 'owner', token: 'KGAT_g…6789', key: null });
  assert.equal(t.holds.omnistack.url, TUNNEL);
  const auth = { authorization: `Bearer ${t.token}` };

  const info = await (await fetch(`${base}/keys/token`, { headers: auth })).json();
  assert.equal(info.name, 'laptop');
  assert.deepEqual(info.scopes, ['omnistack', 'kaggle']);

  const ans = await post('/omnistack', { text: 'hello' }, auth);
  assert.equal(ans.status, 200);
  assert.match((await ans.json()).output.text, /hello/);
  const st = await (await fetch(`${base}/omnistack`, { headers: auth })).json();
  assert.equal(st.connected.token.name, 'laptop');

  kaggleSeen.length = 0;
  const rel = await post('/kaggle/relay/kernels.KernelsApiService/ListKernels', { user: 'owner' }, auth);
  assert.equal(rel.status, 200);
  assert.equal(kaggleSeen[0].auth, `Bearer ${GOOD.token}`, 'the server put the Kaggle key from the token in');

  assert.equal((await fetch(`${base}/keys/token`, { method: 'DELETE', headers: auth })).status, 204);
  assert.equal((await post('/omnistack', { text: 'hello' }, auth)).status, 401, 'revoked');
  assert.equal((await post('/kaggle/relay/kernels.KernelsApiService/ListKernels', {}, auth)).status, 401);
});

test('a token with only the Kaggle key (+ omni key) finds the Omnistack URL by itself', async () => {
  const t = await (await post('/keys/token', { kaggle: GOOD, omnistack: { key: 'omni_test' } })).json();
  const r = await post('/omnistack', { text: 'via kaggle' }, { authorization: `Bearer ${t.token}` });
  assert.equal(r.status, 200);
  const k = await (await post('/keys/token', { kaggle: { username: 'owner', token: 'KGAT_wrong' }, omnistack: { key: 'omni_test' } })).json();
  assert.equal((await post('/omnistack', { text: 'x' }, { authorization: `Bearer ${k.token}` })).status, 401, 'a refused Kaggle key says so');
  assert.equal((await post('/keys/token', { name: 'empty' })).status, 400);
  assert.equal((await fetch(`${base}/omnistack`, { headers: { authorization: 'Bearer omt1.garbage' } })).status, 200, 'info still answers');
  assert.equal((await post('/omnistack', { text: 'x' }, { authorization: 'Bearer omt1.garbage' })).status, 401);
});

test('with OMNI_ADMIN_TOKEN, the server\'s own Omnistack needs a "server" token only the admin can mint', async () => {
  const env = { OMNI_ADMIN_TOKEN: 'admin-of-this-server-123', OMNISTACK_URL: TUNNEL, OMNISTACK_KEY: 'omni_test' };
  const app = createApp({ dataDir: dir, corsOrigins: '*', relayFetch: kaggleFetch, tokens: sealer, omnistack: { fetchImpl: mock.fetchImpl, resolve, env, deadlineMs: 5000 } });
  const srv = await new Promise((r) => {
    const s = app.listen(0, () => r(s));
  });
  const b = `http://127.0.0.1:${srv.address().port}/api`;
  const p = (pth, body, headers = {}) => fetch(`${b}${pth}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  try {
    const open = await p('/omnistack', { text: 'x' });
    assert.equal(open.status, 401);
    assert.equal((await open.json()).code, 'server_token_required');
    assert.equal((await p('/omnistack', { text: 'x' }, { 'x-omnistack-url': TUNNEL, 'x-omnistack-key': 'omni_test' })).status, 200, 'own keys need no token');
    assert.equal((await p('/keys/token', { scopes: ['server'] })).status, 403);
    const t = await (await p('/keys/token', { scopes: ['server'], name: 'team' }, { authorization: `Bearer ${env.OMNI_ADMIN_TOKEN}` })).json();
    assert.equal((await p('/omnistack', { text: 'x' }, { authorization: `Bearer ${t.token}` })).status, 200);
    assert.equal((await fetch(`${b}/keys/token/${t.id}`, { method: 'DELETE', headers: { authorization: `Bearer ${env.OMNI_ADMIN_TOKEN}` } })).status, 204);
    assert.equal((await p('/omnistack', { text: 'x' }, { authorization: `Bearer ${t.token}` })).status, 401);
    const info = await (await fetch(`${b}/keys`)).json();
    assert.equal(info.admin, true);
    assert.equal(info.tokens.persistent, true);
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('auto: one call from the Kaggle key + admin key to a ready token, which works at once', async () => {
  const r = await post('/keys/auto', { kaggle: GOOD, adminKey: mock.admin, name: 'auto test', days: 7 });
  assert.equal(r.status, 201);
  const raw = await r.text();
  assert.ok(!raw.includes(mock.admin) && !raw.includes(GOOD.token), 'no key comes back in clear');
  const j = JSON.parse(raw);
  assert.equal(j.ready, true);
  assert.deepEqual(j.steps.map((s) => [s.step, s.ok]), [['kaggle', true], ['url', true], ['health', true], ['omni key', true], ['token', true]]);
  assert.equal(j.holds.omnistack.url, TUNNEL);
  assert.equal(j.holds.omnistack.notebook, 'owner/omnistack-2-rest-api');
  const ans = await post('/omnistack', { text: 'auto' }, { authorization: `Bearer ${j.token}` });
  assert.equal(ans.status, 200);
  const bad = await post('/keys/auto', { kaggle: { username: 'owner', token: 'KGAT_wrong' } });
  assert.equal(bad.status, 401);
  assert.deepEqual((await bad.json()).steps.map((s) => s.ok), [false]);
});

test('a saved tunnel URL that died is replaced by the current one, found through Kaggle', async () => {
  const t = await (await post('/keys/token', { kaggle: GOOD, omnistack: { url: 'https://old-gone.trycloudflare.com', key: 'omni_test' } })).json();
  const auth = { authorization: `Bearer ${t.token}` };
  const r = await post('/omnistack', { text: 'healed' }, auth);
  assert.equal(r.status, 200);
  assert.match((await r.json()).output.text, /healed/);
  kaggleSeen.length = 0;
  assert.equal((await fetch(`${base}/omnistack/health`, { headers: auth })).status, 200);
  assert.equal(kaggleSeen.length, 0, 'the new URL is remembered: no second Kaggle lookup');
  const plain = await post('/omnistack', { text: 'x' }, { 'x-omnistack-url': 'https://old-gone.trycloudflare.com', 'x-omnistack-key': 'omni_test' });
  assert.equal(plain.status, 502, 'without a Kaggle key there is nothing to heal with');
});
