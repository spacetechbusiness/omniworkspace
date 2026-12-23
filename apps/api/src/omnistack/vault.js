/**
 * A short-lived key vault for the Omnistack API. Callers put their keys in once (AI provider keys,
 * a Kaggle token) and get back an opaque vault token; later requests send only that token in
 * x-omni-vault.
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
const PROVIDERS = ['claude', 'openai', 'gemini', 'grok'];

const str = (v, max = 400) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

/** Keep only the fields the vault holds, as trimmed strings. */
export function cleanSecrets(input = {}) {
  const keys = {};
  for (const p of PROVIDERS) {
    const k = str(input.keys?.[p]);
    if (k) keys[p] = k;
  }
  const kg = input.kaggle || {};
  const kaggle = {};
  if (str(kg.token)) kaggle.token = str(kg.token);
  if (str(kg.username, 100) && str(kg.key)) {
    kaggle.username = str(kg.username, 100);
    kaggle.key = str(kg.key);
  }
  const out = { keys };
  if (Object.keys(kaggle).length) out.kaggle = kaggle;
  return out;
}

/** "sk-ant-…1234" */
export function mask(k) {
  if (!k) return '';
  return k.length <= 10 ? '••••' : `${k.slice(0, 6)}…${k.slice(-4)}`;
}

/** What a vault holds, masked (for responses). */
export function describeSecrets(sec) {
  return {
    keys: Object.fromEntries(Object.entries(sec.keys || {}).map(([p, k]) => [p, mask(k)])),
    kaggle: sec.kaggle ? (sec.kaggle.token ? { token: mask(sec.kaggle.token) } : { username: sec.kaggle.username, key: mask(sec.kaggle.key) }) : null,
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
