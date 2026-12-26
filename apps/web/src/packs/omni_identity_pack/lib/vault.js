/**
 * The one-person lock: the workspace, the owner's hand and voice profiles and any sealed item
 * (the LifePass signing key) are kept only as AES-256-GCM ciphertext on this device, under keys
 * from the fractal tree (fractal.js). The passphrase (and the passkey's PRF output, when the
 * device has one) is the only way back to the root; nothing that could rebuild a key is stored.
 *
 * Stored (localStorage, all public parameters or ciphertext):
 *   omni.vault.v1            {v, kdf: {name, iterations}, salt, nodes: {path: salt}, check,
 *                             passkey?: {credentialId, prfSalt, prf}, voiceGate, items, owner?}
 *   omni.workspace.sealed.v1 {iv, ct} of the workspace JSON (leaf vault/workspace)
 * In memory only, while unlocked: the root and the vault node bytes.
 *
 * Flow: setup() -> unlocked; lock() wipes the keys; unlock({passphrase, prf}) derives them again
 * and proves them on the stored check (a wrong passphrase fails the AES-GCM tag, nothing else
 * is revealed).
 */
import { randomBytes, deriveRoot, deriveNode, aesKeyFrom, seal, open, toB64, fromB64, utf8, unutf8, PBKDF2_ROUNDS } from './fractal.js';

export const VAULT_KEY = 'omni.vault.v1';
export const SEALED_WS_KEY = 'omni.workspace.sealed.v1';
export const PLAIN_WS_KEY = 'omni.workspace.v1';
const CHECK = 'omni-ok';

const store = () => globalThis.localStorage;
let mem = null; // { root, vault } bytes while unlocked
const subs = new Set();
const emit = () => {
  for (const f of subs) {
    try {
      f({ setUp: isSetUp(), locked: isLocked() });
    } catch {}
  }
};

/** Subscribe to lock / unlock / setup / disable. Returns an unsubscribe function. */
export function onVaultChange(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

export function getMeta() {
  try {
    return JSON.parse(store().getItem(VAULT_KEY) || 'null');
  } catch {
    return null;
  }
}
const putMeta = (m) => store().setItem(VAULT_KEY, JSON.stringify(m));

export const isSetUp = () => !!getMeta()?.check;
export const isLocked = () => isSetUp() && !mem;
export const isUnlocked = () => !!mem;

const packSealed = ({ iv, ct }) => ({ iv: toB64(iv), ct: toB64(ct) });
const unpackSealed = ({ iv, ct }) => ({ iv: fromB64(iv), ct: fromB64(ct) });

async function nodeKey(path) {
  if (!mem) throw new Error('locked');
  const meta = getMeta();
  let salt = meta.nodes[path];
  if (!salt) {
    // a new leaf gets its own fresh random salt (the "random" in the fractal tree)
    salt = toB64(randomBytes(16));
    meta.nodes[path] = salt;
    putMeta(meta);
  }
  const bytes = await deriveNode(mem.vault, path, fromB64(salt));
  return aesKeyFrom(bytes);
}

/**
 * Set up the lock. passphrase: what the person says and types (normalised). passkey (optional):
 * {credentialId, prfSalt, prf: Uint8Array|null} from passkey.register(). owner (optional): the
 * hand/voice profiles to seal. voiceGate: require the owner's voice at unlock as well.
 */
export async function setup({ passphrase, passkey = null, owner = null, voiceGate = false, iterations = PBKDF2_ROUNDS }) {
  if (normalizeLen(passphrase) < 8) throw new Error('use a passphrase of at least 8 characters (three or four words is best)');
  const salt = randomBytes(32);
  const prf = passkey?.prf || null;
  const root = await deriveRoot({ passphrase, salt, prf, iterations });
  const vaultSalt = randomBytes(16);
  const vault = await deriveNode(root, 'vault', vaultSalt);
  mem = { root, vault };
  const meta = {
    v: 1,
    kdf: { name: 'PBKDF2-SHA-256', iterations },
    salt: toB64(salt),
    nodes: { vault: toB64(vaultSalt) },
    passkey: passkey ? { credentialId: passkey.credentialId, prfSalt: passkey.prfSalt, prf: !!prf } : null,
    voiceGate: !!voiceGate,
    items: {},
    created: Date.now(),
  };
  putMeta(meta);
  const ck = await nodeKey('vault/check');
  const m2 = getMeta();
  m2.check = packSealed(await seal(ck, CHECK, 'check'));
  putMeta(m2);
  if (owner) await sealOwner(owner);
  emit();
  return { ok: true };
}

const normalizeLen = (p) => String(p || '').normalize('NFKC').replace(/\s+/g, ' ').trim().length;

/** Derive the keys again and prove them on the check. Throws Error('wrong passphrase'). */
export async function unlock({ passphrase, prf = null }) {
  const meta = getMeta();
  if (!meta?.check) throw new Error('no lock is set up');
  if (meta.passkey?.prf && !prf) throw new Error('this lock needs your passkey');
  const root = await deriveRoot({ passphrase, salt: fromB64(meta.salt), prf: meta.passkey?.prf ? prf : null, iterations: meta.kdf.iterations });
  const vault = await deriveNode(root, 'vault', fromB64(meta.nodes.vault));
  const ck = await aesKeyFrom(await deriveNode(vault, 'vault/check', fromB64(meta.nodes['vault/check'])));
  try {
    const t = unutf8(await open(ck, unpackSealed(meta.check), 'check'));
    if (t !== CHECK) throw new Error('bad');
  } catch {
    throw new Error('wrong passphrase');
  }
  mem = { root, vault };
  emit();
  return { ok: true };
}

/** Forget the keys (the ciphertext stays). */
export function lock() {
  if (mem) {
    mem.root.fill(0);
    mem.vault.fill(0);
  }
  mem = null;
  emit();
}

/**
 * Seal the workspace JSON (leaf vault/workspace) and remove the plain copy, so the board exists
 * on this device only as ciphertext. Needs the lock open. O(n) in the JSON size.
 */
export async function sealWorkspace(json, { removePlain = true } = {}) {
  const k = await nodeKey('vault/workspace');
  store().setItem(SEALED_WS_KEY, JSON.stringify(packSealed(await seal(k, json, 'workspace'))));
  if (removePlain) store().removeItem(PLAIN_WS_KEY);
  return true;
}

/** The workspace JSON (string) or null when none was sealed yet. Needs the lock open. */
export async function openWorkspace() {
  const raw = store().getItem(SEALED_WS_KEY);
  if (!raw) return null;
  const k = await nodeKey('vault/workspace');
  return unutf8(await open(k, unpackSealed(JSON.parse(raw)), 'workspace'));
}

/** Owner profiles ({hand, voice}) sealed in the vault meta (leaf vault/owner). */
export async function sealOwner(profiles) {
  const k = await nodeKey('vault/owner');
  const meta = getMeta();
  meta.owner = packSealed(await seal(k, JSON.stringify(profiles || {}), 'owner'));
  putMeta(meta);
}
export async function openOwner() {
  const meta = getMeta();
  if (!meta?.owner) return null;
  const k = await nodeKey('vault/owner');
  return JSON.parse(unutf8(await open(k, unpackSealed(meta.owner), 'owner')));
}

/** Any small secret by id, each in its own leaf vault/items/<id> with its own random salt. */
export async function sealItem(id, text) {
  const k = await nodeKey(`vault/items/${id}`);
  const meta = getMeta();
  meta.items[id] = packSealed(await seal(k, text, `item:${id}`));
  putMeta(meta);
}
export async function openItem(id) {
  const meta = getMeta();
  if (!meta?.items?.[id]) return null;
  const k = await nodeKey(`vault/items/${id}`);
  return unutf8(await open(k, unpackSealed(meta.items[id]), `item:${id}`));
}

/**
 * Turn the lock off: returns the workspace JSON (so the caller can keep it in plain storage) and
 * deletes the vault. Needs the lock open.
 */
export async function disable() {
  const ws = await openWorkspace();
  const owner = await openOwner();
  store().removeItem(SEALED_WS_KEY);
  store().removeItem(VAULT_KEY);
  lock();
  return { workspace: ws, owner };
}
