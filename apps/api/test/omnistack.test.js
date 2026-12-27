// Omnistack tests: a real API server in front of the mock Omnistack (the same REST contract as the
// owner's Kaggle server; no traffic leaves the machine).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { Vault, describeSecrets, cleanSecrets } from '../src/omnistack/vault.js';
import { upstreamConfig, generateBody, generate } from '../src/omnistack/upstream.js';
import { createMockOmnistack, mockReply } from '../src/omnistack/mock.js';

const UP = 'https://omni-tunnel.example.app';
let server;
let base;
let dir;
const mock = createMockOmnistack({ key: 'omni_test' });
const seen = [];
const fetchImpl = (url, init) => {
  seen.push({ url, headers: init.headers });
  return mock.fetchImpl(url, init);
};
// the tunnel host resolves to a public address (SSRF guard), a LAN name to a private one
const resolve = async (host) => (host.endsWith('.example.app') ? [{ address: '93.184.216.34' }] : [{ address: '10.0.0.7' }]);

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'omni-stack-'));
  const app = createApp({ dataDir: dir, corsOrigins: '*', omnistack: { fetchImpl, resolve, env: {}, deadlineMs: 5000 } });
  await new Promise((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${server.address().port}/api/omnistack`;
});
after(async () => {
  await new Promise((r) => server.close(r));
  await rm(dir, { recursive: true, force: true });
});

const conn = { 'x-omnistack-url': UP, 'x-omnistack-key': 'omni_test' };
const post = (body, headers = conn) => fetch(base, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('vault: holds only the Omnistack URL and key, sealed, opened only with the full token, expires', () => {
  let t = 1_000_000;
  const v = new Vault({ sweepMs: 0, now: () => t });
  const { token } = v.put({ omnistack: { url: `${UP}/`, key: 'omni_SECRET_1234567890' }, keys: { claude: 'sk-ant-x' } }, 120);
  const [, id] = token.split('.');
  assert.ok(!v.entries.get(id).ct.toString('latin1').includes('SECRET'), 'ciphertext only');
  const sec = v.open(token);
  assert.deepEqual(sec.omnistack, { url: UP, key: 'omni_SECRET_1234567890' }, 'other providers are not kept');
  assert.equal(sec.keys, undefined);
  assert.deepEqual(describeSecrets(sec), { kaggle: null, omnistack: { url: UP, key: 'omni_S…7890', notebook: null } });
  assert.equal(v.open(`ov1.${id}.${'A'.repeat(43)}`), null, 'a wrong key opens nothing');
  t += 121_000;
  assert.equal(v.open(token), null, 'expired');
  assert.deepEqual(cleanSecrets({ omnistack: { url: 'ftp://x', key: '' } }), {}, 'only http(s) URLs');
});

test('config: the caller wins over the server; a caller URL is checked, the server URL trusted', () => {
  const env = { OMNISTACK_URL: 'http://localhost:8790/', OMNISTACK_KEY: 'omni_server' };
  assert.deepEqual(upstreamConfig({}, env), { url: 'http://localhost:8790', key: 'omni_server', trusted: true });
  assert.deepEqual(upstreamConfig({ omnistack: { key: 'omni_mine' } }, env), { url: 'http://localhost:8790', key: 'omni_mine', trusted: true }, 'own key, server URL');
  assert.deepEqual(upstreamConfig({ omnistack: { url: UP, key: 'k' } }, env), { url: UP, key: 'k', trusted: false });
  assert.deepEqual(upstreamConfig({ omnistack: { url: UP } }, env).key, '', 'the server key never goes to a caller URL');
});

test('request body: loose fields become the upstream contract; media inline, limits clamped', () => {
  const b = generateBody({ prompt: 'hi', outputs: 'text, image,  bogus', tier: 'best', max_tokens: 99999, scenes: 9, voice: 'en_bad!', width: 4000 }, [{ name: 'a.png', data: Buffer.from('x') }]);
  assert.deepEqual(b.outputs, ['text', 'image']);
  assert.equal(b.tier, 'best');
  assert.equal(b.max_tokens, 1024);
  assert.equal(b.scenes, 6);
  assert.equal(b.voice, undefined);
  assert.equal(b.width, 1280);
  assert.equal(b.media, 'base64');
  assert.deepEqual(b.files, [{ name: 'a.png', data: 'eA==' }]);
  assert.deepEqual(generateBody({ text: 'x' }).outputs, ['text']);
});

test('GET describes the route; not connected -> 503 with how to connect', async () => {
  const d = await (await fetch(base)).json();
  assert.deepEqual(d.outputs, ['text', 'image', 'audio', 'video']);
  assert.deepEqual(d.connected, { url: false, key: false, kaggle: false, token: null, from: null });
  const r = await post({ text: 'hello' }, {});
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /not connected.*tunnel URL/);
});

test('text, image, audio and video out; the key goes only to the upstream, as a Bearer token', async () => {
  seen.length = 0;
  const r = await post({ text: 'make a promo for a coffee shop', outputs: ['text', 'image', 'audio', 'video'] });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.status, 'completed');
  assert.match(j.output.text, /coffee shop/);
  assert.equal(j.output.image.mime_type, 'image/png');
  assert.ok(Buffer.from(j.output.image.data, 'base64').subarray(1, 4).toString() === 'PNG', 'the picture bytes are inline');
  assert.equal(Buffer.from(j.output.audio.data, 'base64').subarray(0, 4).toString(), 'RIFF');
  assert.equal(j.output.video.mime_type, 'video/mp4');
  assert.equal(j.usage.credits, 28);
  assert.equal(seen[0].url, `${UP}/v1/generate`);
  assert.equal(seen[0].headers.authorization, 'Bearer omni_test');
  assert.ok(!JSON.stringify(j).includes('omni_test'), 'the key is never echoed');
});

test('files in (multipart); a wrong key is the upstream 401; a private caller URL is refused', async () => {
  const fd = new FormData();
  fd.append('text', 'what is in these?');
  fd.append('outputs', '["text"]');
  fd.append('files', new Blob([Buffer.from('a photo')], { type: 'image/png' }), 'photo.png');
  fd.append('files', new Blob([Buffer.from('some speech')], { type: 'audio/wav' }), 'note.wav');
  const r = await fetch(base, { method: 'POST', headers: conn, body: fd });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.deepEqual(j.inputs.map((i) => i.name), ['photo.png', 'note.wav']);
  const bad = await post({ text: 'x' }, { ...conn, 'x-omnistack-key': 'omni_wrong' });
  assert.equal(bad.status, 401);
  assert.match((await bad.json()).error, /unknown, expired or revoked/);
  const lan = await post({ text: 'x' }, { 'x-omnistack-url': 'https://gpu-box.lan.example', 'x-omnistack-key': 'omni_test' });
  assert.equal(lan.status, 400);
  assert.match((await lan.json()).error, /Omnistack URL: private hosts/);
});

test('a queued job (202) is polled until it is done; usage and health pass through; the vault works end to end', async () => {
  const r = await post({ text: '[slow] a long video please', outputs: ['text'] });
  assert.equal(r.status, 200, 'polled to completion inside the deadline');
  assert.match((await r.json()).output.text, /long video/);
  const v = await (await fetch(`${base}/vault`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ omnistack: { url: UP, key: 'omni_test' } }) })).json();
  assert.deepEqual(v.holds, { kaggle: null, omnistack: { url: UP, key: '••••', notebook: null } }, 'a short key is fully masked');
  const u = await (await fetch(`${base}/usage`, { headers: { 'x-omni-vault': v.token } })).json();
  assert.equal(u.requests_today.limit, 100);
  const h = await (await fetch(`${base}/health`, { headers: { 'x-omni-vault': v.token } })).json();
  assert.equal(h.status, 'ok');
  assert.equal((await fetch(`${base}/jobs/not-hex`, { headers: conn })).status, 400);
});

test('generate(): gives back a 202 with the job id when the deadline passes first', async () => {
  let t = 0;
  const r = await generate({ url: UP, key: 'omni_test' }, generateBody({ text: '[slow] x' }), { fetchImpl: mock.fetchImpl, deadlineMs: 500, now: () => t, sleep: async (ms) => (t += ms) });
  assert.equal(r.status, 202);
  assert.match(r.data.job_id, /^[a-f0-9]{32}$/);
});

test('mock replies: command lines for voice to action, a CALL line for the agent', () => {
  assert.equal(mockReply('...\nSentence: "remind me to call the plumber, thanks"'), 'add task call the plumber');
  assert.equal(mockReply('...\nSentence: "hmm"'), 'NONE');
  assert.match(mockReply('[Tools]\n...\n[Request]\nmake a sticky note saying buy milk'), /CALL add_sticky_note \{"text": "buy milk"\}/);
});
