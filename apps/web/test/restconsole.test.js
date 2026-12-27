import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENDPOINTS, ENDPOINT_BY_ID, exampleBody, buildRequest, redact, mediaOf, toCurl, toPowerShell, toFetch } from '../src/ai/restconsole.js';

const conn = { url: 'https://tunnel.example', key: 'omni_SECRET_123456789' };

test('REST console: every route of the Omni API Omnistack router is listed, POST ones with a valid example body', () => {
  const routes = new Set(ENDPOINTS.map((e) => `${e.method} ${e.path}`));
  for (const r of ['GET /api/omnistack', 'GET /api/omnistack/health', 'GET /api/omnistack/usage', 'POST /api/omnistack', 'GET /api/omnistack/jobs/{job_id}', 'POST /api/omnistack/vault', 'GET /api/omnistack/vault', 'DELETE /api/omnistack/vault']) assert.ok(routes.has(r), r);
  for (const e of ENDPOINTS.filter((x) => x.method === 'POST')) assert.doesNotThrow(() => JSON.parse(exampleBody(e)), e.id);
  assert.equal(exampleBody(ENDPOINT_BY_ID.info), '');
});

test('REST console: requests carry the saved connection only when asked; bad JSON and job ids explain themselves', () => {
  const r = buildRequest(ENDPOINT_BY_ID.text, { base: 'https://api.example/', bodyText: exampleBody(ENDPOINT_BY_ID.text), conn });
  assert.equal(r.method, 'POST');
  assert.equal(r.url, 'https://api.example/api/omnistack');
  assert.equal(r.headers['x-omnistack-key'], conn.key);
  assert.equal(r.headers['content-type'], 'application/json');
  assert.equal(JSON.parse(r.body).outputs[0], 'text');
  const off = buildRequest(ENDPOINT_BY_ID.health, { base: 'https://api.example', conn, useSaved: false });
  assert.deepEqual(off.headers, {});
  assert.equal(off.body, undefined);
  assert.throws(() => buildRequest(ENDPOINT_BY_ID.text, { base: 'x', bodyText: '{text:' }), /not valid JSON/);
  assert.throws(() => buildRequest(ENDPOINT_BY_ID.job, { base: 'x', jobId: '../etc' }), /job_id/);
  assert.equal(buildRequest(ENDPOINT_BY_ID.job, { base: 'x', jobId: 'abc123def456' }).url, 'x/api/omnistack/jobs/abc123def456');
  assert.equal(buildRequest(ENDPOINT_BY_ID['vault-get'], { base: 'x', vault: ' ov1.a.b ' }).headers['x-omni-vault'], 'ov1.a.b');
});

test('REST console: copied snippets never contain the key, the URL or a vault key', () => {
  const r = buildRequest(ENDPOINT_BY_ID.media, { base: 'https://api.example', bodyText: exampleBody(ENDPOINT_BY_ID.media), conn, vault: 'ov1.secretid.secretkey' });
  const v = buildRequest(ENDPOINT_BY_ID['vault-put'], { base: 'https://api.example', bodyText: JSON.stringify({ omnistack: { url: conn.url, key: conn.key }, ttlSec: 60 }), conn });
  for (const [name, fn] of Object.entries({ toCurl, toPowerShell, toFetch })) {
    for (const req of [r, v]) {
      const s = fn(req);
      assert.ok(!s.includes(conn.key), `${name} leaks the key`);
      assert.ok(!s.includes(conn.url), `${name} leaks the URL`);
      assert.ok(!s.includes('secretkey'), `${name} leaks the vault token`);
      assert.ok(s.includes('https://api.example/api/omnistack'), `${name} has the route`);
    }
  }
  assert.match(toCurl(r), /-H "x-omnistack-key: \$OMNISTACK_KEY"/);
  assert.match(toCurl(r), /-d '\{"text":"Draw a red rocket/);
  assert.match(toPowerShell(r), /'x-omnistack-key' = \$env:OMNISTACK_KEY/);
  assert.match(toPowerShell(v), /"key":"\$env:OMNISTACK_KEY"/);
  assert.match(toFetch(r), /'x-omnistack-key': process\.env\.OMNISTACK_KEY/);
  assert.match(toFetch(v), /"key":process\.env\.OMNISTACK_KEY/);
  // a body with a quote survives the shell
  const q = buildRequest(ENDPOINT_BY_ID.text, { base: 'b', bodyText: JSON.stringify({ text: "it's" }) });
  assert.match(toCurl(q), /it'\\''s/);
});

test('REST console: big base64 media are shown as a short label, and found for the preview', () => {
  const big = 'A'.repeat(4000);
  const answer = { status: 'completed', output: { text: 'hi', image: { mime_type: 'image/png', data: big, width: 320 }, audio: { mime_type: 'audio/wav', data: 'UklGRg==' } } };
  const shown = redact(answer);
  assert.match(shown.output.image.data, /^<base64 image\/png, 2\.9 kB>$/);
  assert.equal(shown.output.audio.data, 'UklGRg=='); // short: kept
  assert.equal(shown.output.text, 'hi');
  assert.equal(answer.output.image.data, big); // the answer itself is untouched
  assert.deepEqual(mediaOf(answer).map((m) => m.kind), ['image', 'audio']);
  assert.deepEqual(mediaOf({ error: 'x' }), []);
});

test('REST console: key setup routes; the Omni token, Kaggle and admin keys never reach a snippet', () => {
  const ids = new Set(ENDPOINTS.map((e) => e.id));
  for (const id of ['keys-info', 'kaggle-check', 'omnistack-find', 'omnistack-mint', 'token-create', 'auto', 'token-get', 'token-revoke']) assert.ok(ids.has(id), id);
  const withToken = { ...conn, token: 'omt1.SEALEDsecretTOKEN' };
  const g = buildRequest(ENDPOINT_BY_ID.text, { base: 'https://api.example', bodyText: exampleBody(ENDPOINT_BY_ID.text), conn: withToken });
  assert.equal(g.headers.authorization, 'Bearer omt1.SEALEDsecretTOKEN');
  const a = buildRequest(ENDPOINT_BY_ID.auto, { base: 'https://api.example', bodyText: JSON.stringify({ kaggle: { username: 'me', token: 'KGAT_realsecret' }, adminKey: 'admin_realsecret', url: 'https://t.example' }), conn: withToken });
  for (const fn of [toCurl, toPowerShell, toFetch]) {
    for (const req of [g, a]) {
      const s = fn(req);
      for (const secret of ['SEALEDsecretTOKEN', 'KGAT_realsecret', 'admin_realsecret', conn.key]) assert.ok(!s.includes(secret), `${fn.name} leaks ${secret}`);
    }
  }
  assert.match(toCurl(g), /-H "authorization: Bearer \$OMNI_TOKEN"/);
  assert.match(toPowerShell(g), /'authorization' = "Bearer \$env:OMNI_TOKEN"/);
  assert.match(toFetch(g), /'authorization': `Bearer \$\{process\.env\.OMNI_TOKEN\}`/);
  assert.match(toFetch(a), /"token":process\.env\.KAGGLE_API_TOKEN/);
});
