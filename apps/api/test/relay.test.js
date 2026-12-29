// Relay tests: a real server, a fake upstream fetch (no traffic leaves the machine).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { isPrivateAddress, checkPublicUrl } from '../src/relay.js';

let server;
let base;
let dir;
const calls = [];

const fakeFetch = async (url, init) => {
  calls.push({ url, init });
  if (url.includes('mcp.example.com')) {
    return new Response('event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{}}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream', 'mcp-session-id': 'sess-1', 'set-cookie': 'nope=1' } });
  }
  return new Response(JSON.stringify({ ok: true, echo: init.body ? JSON.parse(Buffer.from(init.body).toString()) : null }), { status: 201, headers: { 'content-type': 'application/json', 'request-id': 'req_1', 'x-internal': 'hidden' } });
};
const fakeResolve = async (host) => (host === 'mcp.example.com' ? [{ address: '93.184.216.34' }] : host === 'evil.example.com' ? [{ address: '10.0.0.5' }] : [{ address: '1.1.1.1' }]);

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'omni-relay-'));
  const app = createApp({ dataDir: dir, corsOrigins: 'https://omni.example', relayFetch: fakeFetch, relayResolve: fakeResolve });
  await new Promise((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((r) => server.close(r));
  await rm(dir, { recursive: true, force: true });
});

test('AI relay: forwards to the fixed provider host with only allowlisted headers', async () => {
  calls.length = 0;
  const r = await fetch(`${base}/api/ai/relay/anthropic/v1/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': 'sk-ant-test', 'anthropic-version': '2023-06-01', 'anthropic-beta': 'server-side-fallback-2026-07-01', cookie: 'session=secret', 'x-forwarded-for': '1.2.3.4', origin: 'https://omni.example' },
    body: JSON.stringify({ model: 'claude-opus-5-5', max_tokens: 10, messages: [] }),
  });
  assert.equal(r.status, 201);
  assert.equal(r.headers.get('request-id'), 'req_1');
  assert.equal(r.headers.get('x-internal'), null, 'upstream headers are allowlisted too');
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://omni.example');
  assert.equal((await r.json()).echo.model, 'claude-opus-5-5');
  assert.equal(calls[0].url, 'https://api.anthropic.com/v1/messages');
  const h = calls[0].init.headers;
  assert.equal(h['x-api-key'], 'sk-ant-test');
  assert.equal(h['anthropic-beta'], 'server-side-fallback-2026-07-01');
  assert.equal(h.cookie, undefined);
  assert.equal(h['x-forwarded-for'], undefined);

  await fetch(`${base}/api/ai/relay/openai/chat/completions`, { method: 'POST', headers: { authorization: 'Bearer sk-x', 'content-type': 'application/json' }, body: '{"a":1}' });
  assert.equal(calls[1].url, 'https://api.openai.com/v1/chat/completions');
  await fetch(`${base}/api/ai/relay/gemini/models?pageSize=200`, { headers: { 'x-goog-api-key': 'AIza' } });
  assert.equal(calls[2].url, 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200');
  assert.equal(calls[2].init.body, undefined);
  await fetch(`${base}/api/ai/relay/grok/models`);
  assert.equal(calls[3].url, 'https://api.x.ai/v1/models');

  const bad = await fetch(`${base}/api/ai/relay/evil/v1/x`, { method: 'POST' });
  assert.equal(bad.status, 404);
  assert.equal(calls.length, 4, 'unknown providers are never fetched');
});

test('AI relay preflight allows provider headers', async () => {
  const r = await fetch(`${base}/api/ai/relay/anthropic/v1/messages`, { method: 'OPTIONS', headers: { origin: 'https://omni.example', 'access-control-request-method': 'POST', 'access-control-request-headers': 'x-api-key,anthropic-version,content-type' } });
  assert.equal(r.status, 204);
  assert.match(r.headers.get('access-control-allow-headers'), /x-api-key/);
});
test('MCP relay: public https only, session header passes back, private hosts refused', async () => {
  calls.length = 0;
  const ok = await fetch(`${base}/api/mcp/relay?url=${encodeURIComponent('https://mcp.example.com/mcp')}`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: 'Bearer tok', 'mcp-protocol-version': '2025-06-18' }, body: '{"jsonrpc":"2.0","id":1,"method":"initialize"}' });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('mcp-session-id'), 'sess-1');
  assert.equal(ok.headers.get('set-cookie'), null);
  assert.match(await ok.text(), /event: message/);
  assert.equal(calls[0].init.headers.authorization, 'Bearer tok');
  assert.equal(calls[0].init.redirect, 'manual', 'redirects are not followed (no hop to a private host)');

  for (const url of ['http://mcp.example.com/mcp', 'https://localhost/mcp', 'https://127.0.0.1/mcp', 'https://[::1]/mcp', 'https://evil.example.com/mcp', 'https://user:pw@mcp.example.com/', 'not a url']) {
    const r = await fetch(`${base}/api/mcp/relay?url=${encodeURIComponent(url)}`, { method: 'POST', body: '{}' });
    assert.ok(r.status === 400 || r.status === 403, `${url} -> ${r.status}`);
  }
  assert.equal(calls.length, 1);
});

test('private address detection', async () => {
  for (const ip of ['10.1.2.3', '127.0.0.1', '192.168.1.1', '172.20.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1']) assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ['1.1.1.1', '93.184.216.34', '2606:4700::1111', '172.32.0.1']) assert.equal(isPrivateAddress(ip), false, ip);
  await assert.rejects(checkPublicUrl('https://metadata.internal/x', { resolve: async () => [{ address: '1.1.1.1' }] }), /private/);
});

test('relay can be turned off', async () => {
  const app = createApp({ dataDir: dir, relay: false, relayFetch: fakeFetch });
  const s = await new Promise((r) => {
    const x = app.listen(0, () => r(x));
  });
  const r = await fetch(`http://127.0.0.1:${s.address().port}/api/mcp/relay?url=https%3A%2F%2Fmcp.example.com%2Fmcp`, { method: "POST", body: "{}" });
  assert.equal(r.status, 404);
  await new Promise((r2) => s.close(r2));
});

test('Kaggle relay: only api.kaggle.com service methods, the token passed through; uploads only to Kaggle storage', async () => {
  calls.length = 0;
  const r = await fetch(`${base}/api/kaggle/relay/kernels.KernelsApiService/ListKernels`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer KGAT_test', cookie: 'session=secret', origin: 'https://omni.example' },
    body: JSON.stringify({ search: 'titanic', pageSize: 5 }),
  });
  assert.equal(r.status, 201, await r.clone().text());
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://omni.example');
  assert.equal((await r.json()).echo.search, 'titanic');
  assert.equal(calls[0].url, 'https://api.kaggle.com/v1/kernels.KernelsApiService/ListKernels');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.authorization, 'Bearer KGAT_test');
  assert.equal(calls[0].init.headers.cookie, undefined);
  // names that are not Kaggle service methods never leave the server
  for (const p of ['..%2F..%2Fadmin/X', 'kernels.KernelsApiService/listKernels', 'evil/ListKernels']) {
    const bad = await fetch(`${base}/api/kaggle/relay/${p}`, { method: 'POST', body: '{}' });
    assert.ok(bad.status === 400 || bad.status === 404, `${p} -> ${bad.status}`);
  }
  assert.equal(calls.length, 1);
  // signed upload URL: Kaggle's storage only, never an arbitrary or private host
  const up = await fetch(`${base}/api/kaggle/relay/upload?url=${encodeURIComponent('https://storage.googleapis.com/kaggle-upload/abc?sig=1')}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{"rows":2}' }); // (the fake upstream echoes JSON)
  assert.equal(up.status, 201);
  assert.equal(calls[1].url, 'https://storage.googleapis.com/kaggle-upload/abc?sig=1');
  assert.equal(calls[1].init.method, 'PUT');
  assert.equal(Buffer.from(calls[1].init.body).toString(), '{"rows":2}');
  const other = await fetch(`${base}/api/kaggle/relay/upload?url=${encodeURIComponent('https://mcp.example.com/x')}`, { method: 'PUT', body: 'x' });
  assert.equal(other.status, 403);
  const priv = await fetch(`${base}/api/kaggle/relay/upload?url=${encodeURIComponent('https://evil.example.com/x')}`, { method: 'PUT', body: 'x' });
  assert.equal(priv.status, 403);
  assert.equal(calls.length, 2);
});
