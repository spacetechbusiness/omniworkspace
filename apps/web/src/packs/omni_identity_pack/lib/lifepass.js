/**
 * LifePass: a digital identity that fits in one QR code.
 *
 *   profile   {v, name, omniId, created, avatar: {w, h, gray, depth}, voice: {bands, f0},
 *              hand: {v}, publicKey (ECDSA P-256 JWK)} + sig (ECDSA-SHA-256 over the canonical
 *              JSON of everything else)
 *   payload   "LP1." + base64url( salt(16) | iv(12) | AES-256-GCM( flag + deflate-raw(JSON) ) )
 *              with the AES key = PBKDF2-SHA-256(passphrase, salt, 200 000)
 *   link      <app>/#lp=<payload>   (the part after # never reaches any server)
 *
 * The whole profile is encrypted: without the passphrase the QR code reads as random bytes.
 * The signature proves the profile was made by the holder of the private key and not changed
 * since; the omni-ID is a hash of the public key, so it cannot be claimed by another key.
 * The private key itself is never in the QR code: it is kept sealed (passphrase-encrypted, and
 * in the vault when the one-person lock is on). The photo is never kept: only a 24 x 24 grey
 * picture and its depth for the AR avatar.
 */
import { randomBytes, toB64, fromB64, utf8, unutf8, canonical, omniId, normalizePassphrase } from './fractal.js';

const subtle = () => globalThis.crypto.subtle;
export const LP_PREFIX = 'LP1.';
export const LP_HASH = '#lp=';
export const LP_ROUNDS = 200_000;
export const LP_KEY_STORE = 'omni.lifepass.v1';

const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGN = { name: 'ECDSA', hash: 'SHA-256' };

/** A new identity key pair (JWKs). The private JWK must only be stored sealed. */
export async function makeIdentity() {
  const kp = await subtle().generateKey(ECDSA, true, ['sign', 'verify']);
  const publicJwk = await subtle().exportKey('jwk', kp.publicKey);
  const privateJwk = await subtle().exportKey('jwk', kp.privateKey);
  return { publicJwk: { kty: publicJwk.kty, crv: publicJwk.crv, x: publicJwk.x, y: publicJwk.y }, privateJwk, omniId: await omniId(publicJwk) };
}

const body = (p) => {
  const { sig, ...rest } = p;
  return canonical(rest);
};

/** Build and sign a profile. */
export async function signProfile(fields, identity) {
  const profile = {
    v: 1,
    name: String(fields.name || '').slice(0, 60),
    omniId: identity.omniId,
    created: fields.created || Date.now(),
    ...(fields.avatar ? { avatar: fields.avatar } : {}),
    ...(fields.voice ? { voice: { bands: fields.voice.bands, f0: fields.voice.f0 } } : {}),
    ...(fields.hand ? { hand: { v: fields.hand.v } } : {}),
    publicKey: identity.publicJwk,
  };
  const key = await subtle().importKey('jwk', identity.privateJwk, ECDSA, false, ['sign']);
  const sig = new Uint8Array(await subtle().sign(SIGN, key, utf8(body(profile))));
  return { ...profile, sig: toB64(sig) };
}

/** {signed, idMatches}: is the signature good and does the omni-ID belong to the key? */
export async function verifyProfile(profile) {
  try {
    const key = await subtle().importKey('jwk', { ...profile.publicKey, ext: true }, ECDSA, false, ['verify']);
    const signed = await subtle().verify(SIGN, key, fromB64(profile.sig), utf8(body(profile)));
    const idMatches = (await omniId(profile.publicKey)) === profile.omniId;
    return { signed, idMatches, valid: signed && idMatches };
  } catch {
    return { signed: false, idMatches: false, valid: false };
  }
}

async function pbkdfKey(passphrase, salt, iterations) {
  const base = await subtle().importKey('raw', utf8(normalizePassphrase(passphrase)), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function streamBytes(bytes, stream) {
  const out = await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
  return new Uint8Array(out);
}
const canZip = () => typeof globalThis.CompressionStream === 'function' && typeof globalThis.DecompressionStream === 'function';

/** Encrypt a profile into a QR payload ("LP1...."). */
export async function encodeLifePass(profile, passphrase, { iterations = LP_ROUNDS } = {}) {
  const json = utf8(JSON.stringify(profile));
  let inner;
  if (canZip()) {
    const z = await streamBytes(json, new CompressionStream('deflate-raw'));
    inner = new Uint8Array(z.length + 1);
    inner[0] = 0x7a; // 'z'
    inner.set(z, 1);
  } else {
    inner = new Uint8Array(json.length + 1);
    inner[0] = 0x6a; // 'j'
    inner.set(json, 1);
  }
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await pbkdfKey(passphrase, salt, iterations);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: utf8('lifepass') }, key, inner));
  const all = new Uint8Array(16 + 12 + ct.length);
  all.set(salt, 0);
  all.set(iv, 16);
  all.set(ct, 28);
  return LP_PREFIX + toB64(all);
}

/** Open a payload with its passphrase: {profile, signed, idMatches, valid}. Throws 'wrong passphrase'. */
export async function decodeLifePass(payload, passphrase, { iterations = LP_ROUNDS } = {}) {
  const text = String(payload || '').replace(/^.*#lp=/, '');
  if (!text.startsWith(LP_PREFIX)) throw new Error('not a LifePass');
  const all = fromB64(text.slice(LP_PREFIX.length));
  const salt = all.subarray(0, 16);
  const iv = all.subarray(16, 28);
  const ct = all.subarray(28);
  let inner;
  try {
    const key = await pbkdfKey(passphrase, salt, iterations);
    inner = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv, additionalData: utf8('lifepass') }, key, ct));
  } catch {
    throw new Error('wrong passphrase');
  }
  const json = inner[0] === 0x7a ? await streamBytes(inner.subarray(1), new DecompressionStream('deflate-raw')) : inner.subarray(1);
  const profile = JSON.parse(unutf8(json));
  return { profile, ...(await verifyProfile(profile)) };
}

export const lifePassLink = (payload, base) => `${base}${LP_HASH}${payload}`;
export const isLifePassHash = (hash) => typeof hash === 'string' && hash.startsWith(LP_HASH + LP_PREFIX);

/** Shrink an avatar {w, h, gray, depth} by half (box average): keeps it fitting the QR code. */
export function shrinkAvatar(a) {
  if (!a || a.w <= 8) return null;
  const w = a.w >> 1;
  const h = a.h >> 1;
  const half = (b64) => {
    const src = fromB64(b64);
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = 2 * y * a.w + 2 * x;
        out[y * w + x] = (src[i] + src[i + 1] + src[i + a.w] + src[i + a.w + 1]) >> 2;
      }
    return toB64(out);
  };
  return { w, h, gray: half(a.gray), depth: half(a.depth) };
}

/**
 * Sign and encode, shrinking the avatar until the link fits maxLen (a QR code's capacity).
 * Returns {profile, payload, link}.
 */
export async function makeLifePass(fields, identity, passphrase, { base = '', maxLen = 2900, iterations = LP_ROUNDS } = {}) {
  let avatar = fields.avatar || null;
  for (;;) {
    const profile = await signProfile({ ...fields, avatar }, identity);
    const payload = await encodeLifePass(profile, passphrase, { iterations });
    const link = lifePassLink(payload, base);
    if (link.length <= maxLen || !avatar) {
      if (link.length > maxLen) throw new Error('profile too large for a QR code');
      return { profile, payload, link };
    }
    avatar = shrinkAvatar(avatar);
  }
}

/** The private key, sealed with the LifePass passphrase (PBKDF2 + AES-GCM), for local storage. */
export async function sealIdentity(identity, passphrase, { iterations = LP_ROUNDS } = {}) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await pbkdfKey(passphrase, salt, iterations);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: utf8('lifepass-key') }, key, utf8(JSON.stringify(identity.privateJwk))));
  return { v: 1, omniId: identity.omniId, publicJwk: identity.publicJwk, salt: toB64(salt), iv: toB64(iv), ct: toB64(ct), iterations };
}

export async function openIdentity(sealed, passphrase) {
  try {
    const key = await pbkdfKey(passphrase, fromB64(sealed.salt), sealed.iterations || LP_ROUNDS);
    const pt = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(sealed.iv), additionalData: utf8('lifepass-key') }, key, fromB64(sealed.ct));
    return { publicJwk: sealed.publicJwk, privateJwk: JSON.parse(unutf8(new Uint8Array(pt))), omniId: sealed.omniId };
  } catch {
    throw new Error('wrong passphrase');
  }
}

/**
 * Browser only: a photo (HTMLImageElement / ImageBitmap / canvas) -> 24 x 24 avatar with grey
 * levels and a depth map (the AR pack's relief, when it is loaded). The photo is not kept.
 */
export async function avatarFromImage(img, size = 24) {
  const big = size * 2;
  const c = document.createElement('canvas');
  c.width = c.height = big;
  const g = c.getContext('2d', { willReadFrequently: true });
  const s = Math.min(img.width, img.height);
  g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, big, big);
  const id = g.getImageData(0, 0, big, big);
  let depthBig = null;
  try {
    const { photoTo3D } = await import('../../omni_ar_pack/lib/relief3d.js');
    const r = photoTo3D({ data: id.data, width: big, height: big });
    let max = 0;
    for (const v of r.heights) max = Math.max(max, v);
    depthBig = Array.from(r.heights, (v) => (max ? Math.round((255 * v) / max) : 0));
  } catch {
    depthBig = null;
  }
  const gray = new Uint8Array(size * size);
  const depth = new Uint8Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let sg = 0;
      let sd = 0;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const p = (2 * y + dy) * big + 2 * x + dx;
        sg += 0.299 * id.data[p * 4] + 0.587 * id.data[p * 4 + 1] + 0.114 * id.data[p * 4 + 2];
        sd += depthBig ? depthBig[p] : 128;
      }
      gray[y * size + x] = Math.round(sg / 4);
      depth[y * size + x] = Math.round(sd / 4);
    }
  return { w: size, h: size, gray: toB64(gray), depth: toB64(depth) };
}
