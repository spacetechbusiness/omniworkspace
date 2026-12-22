// API integration tests: a real HTTP server on an ephemeral port, real fetch calls.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';

let server;
let base;
let dir;

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'omni-api-'));
  const app = createApp({ dataDir: dir, corsOrigins: 'https://omni.example' });
  await new Promise((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((r) => server.close(r));
  await rm(dir, { recursive: true, force: true });
});

const post = (p, body, headers = {}) =>
  fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('health, guarantees, security headers, CORS', async () => {
  const r = await fetch(`${base}/api/health`, { headers: { origin: 'https://omni.example' } });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).ok, true);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://omni.example');
  const g = await (await fetch(`${base}/api/guarantees`)).json();
  assert.equal(g.guarantees.ap_power_sum, 'exact');
  assert.ok(g.whereNormalWins.length >= 5);
});

test('encode -> query -> decode round trip, book scan example', async () => {
  const values = [3, 5, 7, 9, 11, 13, 99, 17, 19, 21, 2, 6, 18, 54, 162, 40, 40, 40, 40];
  const enc = await (await post('/api/omni/encode', { values })).json();
  assert.equal(enc.stats.segments, 3);
  assert.equal(enc.stats.exceptions, 1);
  const q = await (await post('/api/omni/query', { payload: enc.payload, ops: [{ op: 'total' }, { op: 'median' }, { op: 'rangeSum', args: { from: 2, to: 9, p: 2 } }, { op: 'indexOf', args: { v: 54 } }] })).json();
  assert.equal(q.results[0].value, 606);
  assert.equal(q.results[1].value, values.slice().sort((a, b) => a - b)[9]);
  assert.equal(q.results[2].exact, String(values.slice(2, 9).reduce((s, x) => s + x * x, 0)));
  assert.equal(q.results[3].value, 13);
  const dec = await (await post('/api/omni/decode', { payload: enc.payload })).json();
  assert.deepEqual(dec.values, values);
});

test('table encode/analyze/decode: CSV in, rules out, same cells back', async () => {
  const lines = ['date,region,units,price'];
  const regions = ['North', 'South', 'East', 'West'];
  for (let i = 0; i < 4000; i++) lines.push(`${new Date(Date.UTC(2026, 0, 1) + Math.floor(i / 4) * 864e5).toISOString().slice(0, 10)},${regions[i % 4]},${10 + (i % 25)},${(9.5 + (i % 4) * 0.5).toFixed(2)}`);
  const csv = lines.join('\n') + '\n';
  const r = await fetch(`${base}/api/table/encode`, { method: 'POST', headers: { 'content-type': 'text/csv' }, body: csv });
  const enc = await r.json();
  assert.ok(enc.stats.ratio > 50, `ratio ${enc.stats.ratio}`);
  const an = await (await post('/api/table/analyze', { table: enc.table, groupBy: 'region', value: 'units' })).json();
  assert.equal(an.rows, 4000);
  assert.equal(an.columns.units.count, 4000);
  assert.equal(an.groups.length, 4);
  const back = await (await post('/api/table/decode', { table: enc.table })).text();
  assert.equal(back, csv);
});

test('virtual trillion-row column', async () => {
  const v = await (await post('/api/virtual', { spec: 'AP 5 3 1e12', from: 999999999990, count: 5 })).json();
  assert.equal(v.n, 1e12);
  assert.deepEqual(v.values, [0, 1, 2, 3, 4].map((k) => 5 + 3 * (999999999990 + k)));
  assert.equal(v.min, 5);
});

test('command parsing endpoint', async () => {
  const c = await (await post('/api/command', { text: 'average of price from row 10 to 500', columns: ['date', 'price'] })).json();
  assert.equal(c.intent, 'stat');
  assert.equal(c.op, 'mean');
  assert.equal(c.column, 'price');
});

test('workspaces: create, read, update with token, conflicts, rules-only storage, delete', async () => {
  const doc = { title: 'Q1', datasets: { d1: { name: 'sales', csv: 'a,b\n1,x\n2,x\n3,x\n4,x\n' }, d2: { name: 'nums', values: [1, 2, 3, 4, 5, 6] } } };
  const created = await (await post('/api/workspaces', { doc })).json();
  assert.ok(created.id && created.token);
  const got = await (await fetch(`${base}/api/workspaces/${created.id}`)).json();
  assert.equal(got.doc.title, 'Q1');
  assert.equal(got.doc.datasets.d1.csv, undefined, 'raw CSV must not be stored');
  assert.equal(got.doc.datasets.d1.table.kind, 'omni-table');
  assert.equal(got.doc.datasets.d2.values, undefined, 'raw values must not be stored');
  assert.deepEqual(got.doc.datasets.d2.payload.s, [['A', 1, 1, 6]]);
  assert.equal(got.tokenHash, undefined);
  const put = (headers, d) => fetch(`${base}/api/workspaces/${created.id}`, { method: 'PUT', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ doc: d }) });
  assert.equal((await put({}, { title: 'x' })).status, 403);
  assert.equal((await put({ 'x-omni-token': 'wrong' }, { title: 'x' })).status, 403);
  const ok = await put({ 'x-omni-token': created.token, 'If-Match': '1' }, { title: 'Q2' });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).version, 2);
  assert.equal((await put({ 'x-omni-token': created.token, 'If-Match': '1' }, { title: 'Q3' })).status, 409);
  const del = await fetch(`${base}/api/workspaces/${created.id}`, { method: 'DELETE', headers: { 'x-omni-token': created.token } });
  assert.equal(del.status, 204);
  assert.equal((await fetch(`${base}/api/workspaces/${created.id}`)).status, 404);
});

test('bad input gives 4xx, never 500', async () => {
  assert.equal((await post('/api/omni/query', { values: [1, 2, 3], op: 'nope' })).status, 400);
  assert.equal((await post('/api/omni/encode', {})).status, 400);
  assert.equal((await post('/api/omni/encode', { values: ['abc'] })).status, 400);
  assert.equal((await post('/api/virtual', { spec: 'XX 1 2 3' })).status, 400);
  assert.equal((await fetch(`${base}/api/workspaces/..%2f..%2fetc`)).status, 400);
  assert.equal((await fetch(`${base}/api/nothing`)).status, 404);
  const r = await fetch(`${base}/api/omni/encode`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad json' });
  assert.equal(r.status, 400);
});
