import { test } from 'node:test';
import assert from 'node:assert/strict';

// a tiny in-memory localStorage for the vault
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
};

const f = await import('../src/packs/omni_identity_pack/lib/fractal.js');
const vault = await import('../src/packs/omni_identity_pack/lib/vault.js');
const ROUNDS = 1000; // fast for tests; the app uses 600 000

const hex = (b) => Buffer.from(b).toString('hex');

test('fractal tree: same passphrase and salts give the same keys; normalisation', async () => {
  const salt = new Uint8Array(32).fill(7);
  const a = await f.deriveRoot({ passphrase: 'Amber  River Comet', salt, iterations: ROUNDS });
  const b = await f.deriveRoot({ passphrase: ' amber river comet ', salt, iterations: ROUNDS });
  assert.equal(hex(a), hex(b));
  assert.equal(a.length, 32);
  const ns = new Uint8Array(16).fill(1);
  assert.equal(hex(await f.deriveNode(a, 'vault', ns)), hex(await f.deriveNode(b, 'vault', ns)));
});

test('fractal tree: a different salt, path, passphrase or PRF gives a different key', async () => {
  const salt = new Uint8Array(32).fill(7);
  const root = await f.deriveRoot({ passphrase: 'amber river comet', salt, iterations: ROUNDS });
  const other = await f.deriveRoot({ passphrase: 'amber river comets', salt, iterations: ROUNDS });
  const salt2 = await f.deriveRoot({ passphrase: 'amber river comet', salt: new Uint8Array(32).fill(8), iterations: ROUNDS });
  const prf = await f.deriveRoot({ passphrase: 'amber river comet', salt, prf: new Uint8Array(32).fill(3), iterations: ROUNDS });
  const keys = new Set([hex(root), hex(other), hex(salt2), hex(prf)]);
  assert.equal(keys.size, 4);
  const s1 = new Uint8Array(16).fill(1);
  const s2 = new Uint8Array(16).fill(2);
  const n = new Set([hex(await f.deriveNode(root, 'vault', s1)), hex(await f.deriveNode(root, 'vault', s2)), hex(await f.deriveNode(root, 'sign', s1))]);
  assert.equal(n.size, 3);
  const leaf = await f.deriveLeaf(root, 'vault/workspace', { vault: s1, 'vault/workspace': s2 });
  assert.equal(hex(leaf), hex(await f.deriveNode(await f.deriveNode(root, 'vault', s1), 'vault/workspace', s2)));
  await assert.rejects(() => f.deriveNode(root, 'x', new Uint8Array(4)), /salt/);
});

test('seal / open: round trip; wrong key, wrong context or one changed byte fails', async () => {
  const k1 = await f.aesKeyFrom(f.randomBytes(32));
  const k2 = await f.aesKeyFrom(f.randomBytes(32));
  const box = await f.seal(k1, 'the board as rules', 'workspace');
  assert.equal(box.iv.length, 12);
  assert.equal(f.unutf8(await f.open(k1, box, 'workspace')), 'the board as rules');
  await assert.rejects(() => f.open(k2, box, 'workspace'));
  await assert.rejects(() => f.open(k1, box, 'owner'));
  const bad = { iv: box.iv, ct: box.ct.slice() };
  bad.ct[0] ^= 1;
  await assert.rejects(() => f.open(k1, bad, 'workspace'));
  // a fresh IV every time: the same text never looks the same twice
  const again = await f.seal(k1, 'the board as rules', 'workspace');
  assert.notEqual(hex(again.ct), hex(box.ct));
});

test('random challenge: words from the 256-word list, every byte maps to one word', () => {
  assert.equal(f.WORDS.length, 256);
  assert.equal(new Set(f.WORDS).size, 256);
  const counts = new Map();
  for (let i = 0; i < 4000; i++) for (const w of f.randomChallenge(3)) counts.set(w, (counts.get(w) || 0) + 1);
  for (const w of counts.keys()) assert.ok(f.WORDS.includes(w));
  // 12 000 draws over 256 words: expect ~47 each; every word appears and none dominates
  assert.ok(counts.size > 250);
  assert.ok(Math.max(...counts.values()) < 100);
});

test('omni-ID: stable for one key, different for another', async () => {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const id = await f.omniId(jwk);
  assert.match(id, /^[A-Z2-7]{4}(-[A-Z2-7]{4}){4}$/);
  assert.equal(await f.omniId({ ...jwk, key_ops: ['verify'], ext: true }), id);
  const kp2 = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  assert.notEqual(await f.omniId(await crypto.subtle.exportKey('jwk', kp2.publicKey)), id);
});

test('vault: setup, seal the workspace, lock, wrong passphrase, unlock, open', async () => {
  mem.clear();
  mem.set(vault.PLAIN_WS_KEY, '{"plain":true}');
  const states = [];
  const off = vault.onVaultChange((s) => states.push(s));
  await assert.rejects(() => vault.setup({ passphrase: 'short', iterations: ROUNDS }), /at least 8/);
  await vault.setup({ passphrase: 'amber river comet', iterations: ROUNDS, owner: { voice: { bands: [1, 2], f0: 140 } } });
  assert.ok(vault.isSetUp() && vault.isUnlocked() && !vault.isLocked());
  await vault.sealWorkspace('{"windows":[1,2,3]}');
  assert.equal(mem.get(vault.PLAIN_WS_KEY), undefined, 'the plain copy is removed');
  const stored = [...mem.values()].join(' ');
  assert.ok(!stored.includes('windows') && !stored.includes('amber') && !stored.includes('140'), 'nothing readable is stored');
  vault.lock();
  assert.ok(vault.isLocked());
  await assert.rejects(() => vault.openWorkspace(), /locked/);
  await assert.rejects(() => vault.unlock({ passphrase: 'amber river comets' }), /wrong passphrase/);
  await vault.unlock({ passphrase: 'Amber River  Comet' });
  assert.equal(await vault.openWorkspace(), '{"windows":[1,2,3]}');
  assert.deepEqual(await vault.openOwner(), { voice: { bands: [1, 2], f0: 140 } });
  await vault.sealItem('lifepass-key', 'secret jwk');
  assert.equal(await vault.openItem('lifepass-key'), 'secret jwk');
  // every leaf has its own random salt
  const nodes = vault.getMeta().nodes;
  assert.ok(nodes['vault/workspace'] && nodes['vault/owner'] && nodes['vault/items/lifepass-key']);
  assert.equal(new Set(Object.values(nodes)).size, Object.keys(nodes).length);
  const out = await vault.disable();
  assert.equal(out.workspace, '{"windows":[1,2,3]}');
  assert.ok(!vault.isSetUp());
  off();
  assert.ok(states.some((s) => s.locked) && states.some((s) => !s.locked));
});

test('vault with a passkey PRF: the passphrase alone does not open it', async () => {
  mem.clear();
  const prf = new Uint8Array(32).fill(9);
  await vault.setup({ passphrase: 'amber river comet', iterations: ROUNDS, passkey: { credentialId: 'abc', prfSalt: 'def', prf } });
  vault.lock();
  await assert.rejects(() => vault.unlock({ passphrase: 'amber river comet' }), /passkey/);
  await assert.rejects(() => vault.unlock({ passphrase: 'amber river comet', prf: new Uint8Array(32).fill(1) }), /wrong passphrase/);
  await vault.unlock({ passphrase: 'amber river comet', prf });
  assert.ok(vault.isUnlocked());
  assert.equal(vault.getMeta().passkey.credentialId, 'abc');
  assert.ok(!JSON.stringify(vault.getMeta()).includes('"prf":{'), 'the PRF output is never stored');
  vault.lock();
});
