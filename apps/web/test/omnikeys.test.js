import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kaggleCreds, createToken, checkKaggle, revokeToken, KeysError } from '../src/ai/omnikeys.js';

test('Kaggle key: a token, a legacy 32-hex key, or a whole kaggle.json', () => {
  assert.deepEqual(kaggleCreds({ username: ' me ', secret: 'KGAT_abc' }), { username: 'me', token: 'KGAT_abc' });
  assert.deepEqual(kaggleCreds({ username: 'me', secret: '0123456789abcdef0123456789ABCDEF' }), { username: 'me', key: '0123456789abcdef0123456789ABCDEF' });
  assert.deepEqual(kaggleCreds({ secret: '{"username":"json-user","key":"k123"}' }), { username: 'json-user', key: 'k123' });
});

test('key setup calls: JSON bodies to /api/keys, the token as a Bearer, errors with their code', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, init });
    if (url.endsWith('/kaggle/check')) return new Response(JSON.stringify({ error: 'Kaggle refused this key (401)', code: 'kaggle_refused' }), { status: 401 });
    if (init.method === 'DELETE') return new Response(null, { status: 204 });
    return new Response(JSON.stringify({ token: 'omt1.abc', id: 'x' }), { status: 201 });
  };
  const t = await createToken('https://api.example', { name: 'n', omnistack: { key: 'omni_1' } }, { fetchImpl });
  assert.equal(t.token, 'omt1.abc');
  assert.equal(seen[0].url, 'https://api.example/api/keys/token');
  assert.equal(JSON.parse(seen[0].init.body).omnistack.key, 'omni_1');
  await assert.rejects(checkKaggle('https://api.example', { username: 'u', token: 'bad' }, { fetchImpl }), (e) => e instanceof KeysError && e.code === 'kaggle_refused' && e.status === 401);
  await revokeToken('https://api.example', 'omt1.abc', { fetchImpl });
  assert.equal(seen.at(-1).init.headers.authorization, 'Bearer omt1.abc');
  await assert.rejects(createToken('', {}), /needs the Omni API/);
});

test('an older server without /api/keys says so', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ error: 'no route POST /keys/token' }), { status: 404 });
  await assert.rejects(createToken('https://old.example', {}, { fetchImpl }), (e) => e.code === 'old_server');
});
