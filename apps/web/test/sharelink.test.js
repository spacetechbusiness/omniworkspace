import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode } from 'uqr';
import { lifetimeLink, encodeFragment, decodeFragment, isShareFragment, shareBase, saveShareBackup, takeShareBackup, PUBLIC_URL, QR_MAX } from '../src/lib/sharelink.js';

const state = {
  windows: [
    { id: 'w1', kind: 'sticky', x: 10, y: 20, w: 240, h: 200, z: 1, props: { text: 'Rendezvous at 0900 ✓' } },
    { id: 'w2', kind: 'doc', x: 300, y: 20, w: 600, h: 400, z: 2, props: { title: 'Plan', text: '# Plan\n\nShip it.', apiKey: 'sk-should-not-travel' } },
  ],
  camera: { x: -5, y: 7, zoom: 1.25 },
  meetings: [{ id: 'm1', title: 'Standup', start: 1767000000000, minutes: 15 }],
  tasks: [{ id: 't1', title: 'pack the gear', done: false }],
  datasets: {},
  settings: { theme: 'galaxy', apiUrl: 'https://private.example', ai: { provider: 'anthropic' } },
  aiComponents: [{ id: 'c1', name: 'Mine', system: 'private prompt' }],
  mcpServers: [{ id: 's1', name: 'internal', url: 'https://mcp.internal.example', enabled: true }],
  twin: { name: 'Me', mode: 'approve', jobs: [] },
};

test('lifetime link: round trip, compressed, only the board travels', async () => {
  const url = await lifetimeLink(state, { base: 'https://app.example/omni/' });
  assert.match(url, /^https:\/\/app\.example\/omni\/#w=z[A-Za-z0-9_-]+$/);
  const hash = url.slice(url.indexOf('#'));
  assert.ok(isShareFragment(hash));
  assert.ok(!url.includes('private'), 'no settings, prompts or MCP URLs in the link');
  const ws = await decodeFragment(hash);
  assert.deepEqual(ws.windows.map((w) => w.id), ['w1', 'w2']);
  assert.equal(ws.windows[0].props.text, 'Rendezvous at 0900 ✓');
  assert.equal(ws.windows[1].props.apiKey, undefined, 'secret-looking keys are scrubbed');
  assert.deepEqual(ws.camera, state.camera);
  assert.equal(ws.tasks[0].title, 'pack the gear');
  assert.equal(ws.meetings.length, 1);
  for (const k of ['settingsPatch', 'aiComponents', 'mcpServers', 'twin']) assert.equal(k in ws, false, `${k} stays with the sender`);
});

test('lifetime link: a small board fits in a QR code', async () => {
  const url = await lifetimeLink(state, { base: PUBLIC_URL });
  assert.ok(url.length < QR_MAX, `${url.length} chars`);
  const qr = encode(url, { ecc: 'M' });
  assert.ok(qr.size >= 21 && qr.data.length === qr.size);
});

test('lifetime link: uncompressed form, damaged links, other fragments', async () => {
  const z = await encodeFragment(state);
  const json = `#w=j${Buffer.from(JSON.stringify({ format: 'omniws', version: 1, workspace: { windows: state.windows } })).toString('base64url')}`;
  assert.equal((await decodeFragment(json)).windows.length, 2);
  await assert.rejects(decodeFragment(z.slice(0, z.length / 2)), /damaged|cut short/);
  await assert.rejects(decodeFragment('#w=xAAAA'), /format/);
  assert.equal(isShareFragment('#section'), false);
  assert.equal(isShareFragment('#w='), false);
});

test('share base: the page address, or the public site inside the phone apps', () => {
  assert.equal(shareBase({ protocol: 'https:', origin: 'https://a.example', pathname: '/omni/' }), 'https://a.example/omni/');
  assert.equal(shareBase({ protocol: 'capacitor:', origin: 'capacitor://localhost', pathname: '/' }), PUBLIC_URL);
  globalThis.window = { Capacitor: { isNativePlatform: () => true } };
  try {
    assert.equal(shareBase({ protocol: 'https:', origin: 'https://localhost', pathname: '/' }), PUBLIC_URL);
  } finally {
    delete globalThis.window;
  }
});

test('opening a link keeps the board that was there', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  assert.equal(saveShareBackup({ windows: [] }, storage), false, 'an empty board is not kept');
  assert.equal(saveShareBackup(state, storage), true);
  const back = takeShareBackup(storage);
  assert.deepEqual(back.windows.map((w) => w.id), ['w1', 'w2']);
  assert.equal(takeShareBackup(storage), null, 'restored once');
});
