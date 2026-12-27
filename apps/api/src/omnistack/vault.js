/**
 * A short-lived key vault for the Omnistack API. Callers put their Kaggle key and Omnistack
 * connection in once (the tunnel URL of their Kaggle Omnistack server and its omni_… API key) and
 * get back an opaque vault token; later requests send only that token in x-omni-vault. For a token
 * that survives restarts, see ../tokens.js (sealed omt1 tokens).
 *
 * Hidden by design:
 *   - each entry is sealed with AES-256-GCM under a fresh random 256-bit key that exists only
 *     inside the caller's token; the server keeps the ciphertext, never that key, so stored entries
 *     cannot be read without the token (not by a log, a heap dump or another caller);
 *   - entries live in memory only (never on disk), expire (default 1 hour, at most 24 hours) and
 *     are gone on restart; DELETE wipes one at once;
 *   - nothing in here is logged, and keys are never echoed back (only masked).
 *
 * Token: ov1.<id>.<key>, both parts base64url.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export const VAULT_HEADER = 'x-omni-vault';
const PREFIX = 'ov1';
const DEFAULT_TTL = 3600;
const MAX_TTL = 86_400;
const str = (v, max = 400) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

/**
 * Keep only the fields the vault holds, as trimmed strings:
 *   {kaggle: {username?, token?, key?}, omnistack: {url?, key?, notebook?}}
 * kaggle.token is a Kaggle API token (Bearer); kaggle.key the legacy kaggle.json key (Basic, with
 * the username). omnistack.notebook ("owner/slug") is where to look up the tunnel URL on Kaggle.
 */
export function cleanSecrets(input = {}) {
  const out = {};
  const o = input.omnistack || {};
  const omnistack = {};
  const url = str(o.url, 300);
  if (url && /^https?:\/\//i.test(url)) omnistack.url = url.replace(/\/+$/, '');
  if (str(o.key)) omnistack.key = str(o.key);
  if (/^[\w-]{1,60}\/[\w-]{1,100}$/.test(str(o.notebook) || '')) omnistack.notebook = str(o.notebook);
  if (Object.keys(omnistack).length) out.omnistack = omnistack;
  const k = input.kaggle || {};
  const kaggle = {};
  if (/^[\w-]{1,60}$/.test(str(k.username) || '')) kaggle.username = str(k.username);
  if (str(k.token)) kaggle.token = str(k.token);
  if (str(k.key, 100)) kaggle.key = str(k.key, 100);
  if (kaggle.token || (kaggle.key && kaggle.username)) out.kaggle = kaggle;
  return out;
}

/** "omni_A…1234" */
export function mask(k) {
  if (!k) return '';
  return k.length <= 10 ? '••••' : `${k.slice(0, 6)}…${k.slice(-4)}`;
}

/** What a vault holds, masked (for responses). */
export function describeSecrets(sec) {
  const o = sec.omnistack;
  const k = sec.kaggle;
  return {
    kaggle: k ? { username: k.username || null, token: k.token ? mask(k.token) : null, key: k.key ? mask(k.key) : null } : null,
    omnistack: o ? { url: o.url || null, key: o.key ? mask(o.key) : null, notebook: o.notebook || null } : null,
  };
}

export class Vault {
  constructor({ maxEntries = 5000, now = () => Date.now(), sweepMs = 60_000 } = {}) {
    this.entries = new Map();
    this.maxEntries = maxEntries;
    this.now = now;
    if (sweepMs) {
      this.timer = setInterval(() => this.sweep(), sweepMs);
      this.timer.unref?.();
    }
  }

  /** Seal secrets; returns { token, id, expiresAt }. */
  put(secrets, ttlSec = DEFAULT_TTL) {
    const ttl = Math.min(MAX_TTL, Math.max(60, Number(ttlSec) || DEFAULT_TTL));
    this.sweep();
    if (this.entries.size >= this.maxEntries) throw Object.assign(new Error('vault is full; try again later'), { status: 503 });
    const id = randomBytes(12).toString('base64url');
    const key = randomBytes(32);
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key, iv);
    c.setAAD(Buffer.from(id));
    const ct = Buffer.concat([c.update(JSON.stringify(cleanSecrets(secrets)), 'utf8'), c.final()]);
    const expiresAt = this.now() + ttl * 1000;
    this.entries.set(id, { iv, tag: c.getAuthTag(), ct, expiresAt });
    return { token: `${PREFIX}.${id}.${key.toString('base64url')}`, id, expiresAt: new Date(expiresAt).toISOString() };
  }

  static parse(token) {
    const m = /^ov1\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{43})$/.exec(String(token || '').trim());
    return m ? { id: m[1], key: Buffer.from(m[2], 'base64url') } : null;
  }

  /** The secrets for a token, or null (unknown, expired or wrong key). */
  open(token) {
    const t = Vault.parse(token);
    if (!t || t.key.length !== 32) return null;
    const e = this.entries.get(t.id);
    if (!e) return null;
    if (e.expiresAt <= this.now()) {
      this.entries.delete(t.id);
      return null;
    }
    try {
      const d = createDecipheriv('aes-256-gcm', t.key, e.iv);
      d.setAAD(Buffer.from(t.id));
      d.setAuthTag(e.tag);
      const plain = Buffer.concat([d.update(e.ct), d.final()]).toString('utf8');
      return { ...JSON.parse(plain), expiresAt: new Date(e.expiresAt).toISOString() };
    } catch {
      return null;
    }
  }

  /** Wipe an entry; only the full token (with its key) can do that. */
  remove(token) {
    const t = Vault.parse(token);
    if (!t || !this.open(token)) return false;
    const e = this.entries.get(t.id);
    if (e) {
      e.ct.fill(0);
      this.entries.delete(t.id);
    }
    return true;
  }

  sweep() {
    const now = this.now();
    for (const [id, e] of this.entries) {
      if (e.expiresAt <= now) {
        e.ct.fill(0);
        this.entries.delete(id);
      }
    }
  }

  get size() {
    return this.entries.size;
  }

  close() {
    clearInterval(this.timer);
  }
}
