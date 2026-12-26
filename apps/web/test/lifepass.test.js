import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as lp from '../src/packs/omni_identity_pack/lib/lifepass.js';
import { toB64 } from '../src/packs/omni_identity_pack/lib/fractal.js';

const IT = 1000; // fast for tests; the app uses 200 000
const QR_MAX = 2900; // apps/web/src/lib/sharelink.js
const BASE = 'https://spacetechbusiness.github.io/omniworkspace/';

const avatar = (n) => {
  const g = new Uint8Array(n * n).map((_, i) => (i * 37) % 256);
  const d = new Uint8Array(n * n).map((_, i) => (i * 11) % 256);
  return { w: n, h: n, gray: toB64(g), depth: toB64(d) };
};
const fields = (n = 24) => ({
  name: 'Ada Example',
  avatar: avatar(n),
  voice: { bands: Array.from({ length: 24 }, (_, i) => +(Math.sin(i) * 7).toFixed(3)), f0: 141.5 },
  hand: { v: Array.from({ length: 19 }, (_, i) => +(0.05 + i * 0.01).toFixed(5)) },
});

test('LifePass: sign, encrypt, decode with the passphrase, signature and omni-ID check', async () => {
  const id = await lp.makeIdentity();
  const { profile, payload, link } = await lp.makeLifePass(fields(), id, 'Amber River Comet', { base: BASE, iterations: IT });
  assert.ok(payload.startsWith('LP1.'));
  assert.ok(link.startsWith(`${BASE}#lp=LP1.`));
  assert.ok(link.length <= QR_MAX, `link ${link.length} fits a QR code`);
  assert.ok(!payload.includes('Ada'), 'the profile is encrypted');
  const out = await lp.decodeLifePass(link, ' amber river  comet', { iterations: IT });
  assert.equal(out.profile.name, 'Ada Example');
  assert.equal(out.profile.omniId, id.omniId);
  assert.equal(out.profile.voice.f0, 141.5);
  assert.ok(out.valid && out.signed && out.idMatches);
  assert.deepEqual(out.profile, profile);
  assert.ok(lp.isLifePassHash(`#lp=${payload}`));
});

test('LifePass: a wrong passphrase fails; a changed profile fails the signature', async () => {
  const id = await lp.makeIdentity();
  const { profile, payload } = await lp.makeLifePass(fields(), id, 'amber river comet', { iterations: IT });
  await assert.rejects(() => lp.decodeLifePass(payload, 'amber river', { iterations: IT }), /wrong passphrase/);
  // tamper: change the name, re-encrypt with the right passphrase (an attacker who knows it)
  const forged = await lp.encodeLifePass({ ...profile, name: 'Mallory' }, 'amber river comet', { iterations: IT });
  const out = await lp.decodeLifePass(forged, 'amber river comet', { iterations: IT });
  assert.equal(out.signed, false);
  assert.equal(out.valid, false);
  // swap in another key: the signature may verify but the omni-ID no longer matches it
  const other = await lp.makeIdentity();
  const swapped = await lp.signProfile({ ...fields(), created: profile.created }, { ...other, omniId: id.omniId });
  const v = await lp.verifyProfile(swapped);
  assert.equal(v.signed, true);
  assert.equal(v.idMatches, false);
});

test('LifePass: an avatar too big for a QR code is shrunk until it fits', async () => {
  const id = await lp.makeIdentity();
  const { profile, link } = await lp.makeLifePass(fields(64), id, 'amber river comet', { base: BASE, iterations: IT });
  assert.ok(link.length <= QR_MAX);
  assert.ok(profile.avatar.w < 64);
  assert.equal(lp.shrinkAvatar(avatar(24)).w, 12);
  assert.equal(lp.shrinkAvatar(avatar(8)), null);
});

test('LifePass: works without CompressionStream (plain JSON inside the ciphertext)', async () => {
  const CS = globalThis.CompressionStream;
  const DS = globalThis.DecompressionStream;
  try {
    globalThis.CompressionStream = undefined;
    globalThis.DecompressionStream = undefined;
    const id = await lp.makeIdentity();
    const { payload } = await lp.makeLifePass({ ...fields(), avatar: avatar(12) }, id, 'amber river comet', { iterations: IT });
    const out = await lp.decodeLifePass(payload, 'amber river comet', { iterations: IT });
    assert.ok(out.valid);
  } finally {
    globalThis.CompressionStream = CS;
    globalThis.DecompressionStream = DS;
  }
});

test('LifePass key: sealed with the passphrase, never in plain text', async () => {
  const id = await lp.makeIdentity();
  const sealed = await lp.sealIdentity(id, 'amber river comet', { iterations: IT });
  assert.ok(!JSON.stringify(sealed).includes(id.privateJwk.d));
  const back = await lp.openIdentity(sealed, 'amber river comet');
  assert.equal(back.privateJwk.d, id.privateJwk.d);
  await assert.rejects(() => lp.openIdentity(sealed, 'nope nope nope'), /wrong passphrase/);
});
