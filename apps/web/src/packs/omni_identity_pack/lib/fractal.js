/**
 * The fractal key tree of the one-person lock. Standard primitives only (WebCrypto):
 * CSPRNG (crypto.getRandomValues), PBKDF2-SHA-256, HKDF-SHA-256, AES-256-GCM, SHA-256.
 * Nothing here is new cryptography; the "multiomni" part is the structure:
 *
 *                       passphrase (NFKC, lower case, single spaces)
 *                                   │  PBKDF2-SHA-256, 600 000 rounds, 32-byte random salt
 *                                   ▼
 *        passkey PRF (32 B) ──► HKDF-Extract ──► ROOT (32 bytes, memory only)
 *                                   │
 *            ┌──────────────┬───────┴───────┬──────────────┐      node = HKDF(parent,
 *            ▼              ▼               ▼              ▼             salt_node (16 random B),
 *         vault          lifepass          sign        challenge         info "omni/<path>")
 *       ┌───┴───┐        ┌──┴──┐
 *       ▼       ▼        ▼     ▼          every level is the same step (self-similar: a fractal);
 *   workspace  owner   qr-1   qr-2        every node has its own random salt (random nature), so
 *                                         knowing one leaf says nothing about its siblings.
 *
 * Cost: the root costs one PBKDF2 (fixed, slow on purpose: ~0.3-1 s); each node is one HKDF,
 * so a leaf at depth d costs O(d) HKDF calls (microseconds); sealing n bytes is O(n).
 */
const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

export const PBKDF2_ROUNDS = 600_000;

/** n bytes from the operating system's CSPRNG. */
export function randomBytes(n) {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
}

/** Same words, same key: Unicode NFKC, lower case, single spaces, trimmed. */
export function normalizePassphrase(p) {
  return String(p || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export const toB64 = (bytes) => {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const fromB64 = (text) => {
  const s = atob(String(text).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(text).length + 3) % 4));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};
export const utf8 = (s) => enc.encode(s);
export const unutf8 = (b) => dec.decode(b);

async function hkdfBytes(ikm, salt, info, length = 32) {
  const k = await subtle().importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await subtle().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(info) }, k, length * 8);
  return new Uint8Array(bits);
}

/** HKDF-Extract (RFC 5869): PRK = HMAC-SHA-256(salt, ikm). */
async function hkdfExtract(salt, ikm) {
  const k = await subtle().importKey('raw', salt, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle().sign('HMAC', k, ikm));
}

/**
 * The root: PBKDF2-SHA-256(passphrase, salt, rounds), then, with a passkey's PRF output,
 * HKDF-Extract(salt = PRF, ikm = that), so both factors are needed. 32 bytes.
 */
export async function deriveRoot({ passphrase, salt, prf = null, iterations = PBKDF2_ROUNDS }) {
  if (!salt || salt.length < 16) throw new Error('salt must be at least 16 bytes');
  const base = await subtle().importKey('raw', enc.encode(normalizePassphrase(passphrase)), 'PBKDF2', false, ['deriveBits']);
  const stretched = new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, 256));
  return prf ? hkdfExtract(prf, stretched) : stretched;
}

/** One step down the tree: HKDF(parent, node salt, "omni/<path>"). Same step at every level. */
export async function deriveNode(parent, path, salt) {
  if (!salt || salt.length < 16) throw new Error('node salt must be at least 16 bytes');
  return hkdfBytes(parent, salt, `omni/${path}`);
}

/** Walk a path ("vault/workspace") from the root; salts: {"vault": bytes, "vault/workspace": bytes}. O(depth). */
export async function deriveLeaf(root, path, salts) {
  let key = root;
  let at = '';
  for (const part of path.split('/')) {
    at = at ? `${at}/${part}` : part;
    if (!salts[at]) throw new Error(`no salt for ${at}`);
    key = await deriveNode(key, at, salts[at]);
  }
  return key;
}

/** 32 key bytes -> a non-extractable AES-256-GCM key. */
export function aesKeyFrom(bytes) {
  return subtle().importKey('raw', bytes, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** AES-256-GCM with a fresh random 12-byte IV. aad (optional string) binds the context. */
export async function seal(key, plaintext, aad = '') {
  const iv = randomBytes(12);
  const data = typeof plaintext === 'string' ? enc.encode(plaintext) : plaintext;
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, data));
  return { iv, ct };
}

/** Opens what seal made; throws on a wrong key, a wrong aad or any change to the bytes. */
export async function open(key, { iv, ct }, aad = '') {
  return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, ct));
}

/** 256 short, distinct, easy-to-say words: one random byte picks one word, so every word is equally likely. */
export const WORDS = (
  'acorn amber anchor apple arrow aspen atlas autumn bamboo banjo basil beacon berry bison blossom bramble breeze brick bronze buffalo ' +
  'cactus camel candle canyon carbon cedar cello cherry chess cider cinder citrus clover cobalt comet copper coral cosmos cotton crane ' +
  'crystal cypress daisy delta denim desert dolphin dragon drift dune eagle ember emerald falcon fern fiddle fig flame flint forest ' +
  'fossil fox galaxy garnet gecko geyser ginger glacier granite grape gravel harbor hazel heron honey horizon husky iceberg indigo iris ' +
  'island ivory jade jaguar jasmine jelly jungle kayak kelp kettle kiwi koala lagoon lantern laurel lava lemon lilac lime linen lizard ' +
  'llama lotus lunar lynx magnet mango maple marble meadow melon meteor mint mirror mocha moose moss mountain mule nebula nectar nickel ' +
  'nimbus noodle nutmeg oak oasis ocean olive onyx opal orbit orchid otter owl oyster paddle palm panda papaya parrot peach pebble ' +
  'pepper pine planet plum polar poppy prairie prism pumpkin quail quartz quill rabbit radar rain raven reef ribbon river robin rocket ' +
  'rose ruby saffron sage salmon sapphire satin sequoia shadow shell silver sketch slate sonar sparrow spice spruce squid star stone ' +
  'storm sugar summit sunset swan tango teal thistle thunder tiger timber topaz torch tulip tundra turtle velvet violet volcano walnut ' +
  'walrus wave willow window winter wolf wombat yacht yarrow yeti yogurt zebra zenith zephyr zinc basalt beetle bobcat cobra cricket ' +
  'dahlia ferret goose hamster jackal lemur mantis marten minnow narwhal osprey panther pelican puffin quokka salamander sloth stork tapir ' +
  'alpine badger canoe dingo egret finch gopher hyena ibis jaybird kestrel lobster magpie'
)
  .split(' ')
  .filter(Boolean);

/** n random words to say at unlock (a recording made earlier will not have them). */
export function randomChallenge(n = 3) {
  const b = randomBytes(n);
  return Array.from(b, (x) => WORDS[x]);
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(bytes) {
  let bits = 0;
  let v = 0;
  let out = '';
  for (const b of bytes) {
    v = (v << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(v >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(v << (5 - bits)) & 31];
  return out;
}

/** Canonical JSON: keys sorted at every level, so the same data always gives the same bytes. */
export function canonical(x) {
  if (Array.isArray(x)) return `[${x.map(canonical).join(',')}]`;
  if (x && typeof x === 'object') return `{${Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(x[k])}`).join(',')}}`;
  return JSON.stringify(x);
}

/** omni-ID: base32(SHA-256(canonical public JWK)), first 20 characters in groups of 4. */
export async function omniId(publicJwk) {
  const { kty, crv, x, y } = publicJwk;
  const h = new Uint8Array(await subtle().digest('SHA-256', enc.encode(canonical({ crv, kty, x, y }))));
  return base32(h).slice(0, 20).match(/.{4}/g).join('-');
}
