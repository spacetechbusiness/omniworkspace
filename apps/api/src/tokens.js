/**
 * Omni secret tokens: one token that carries a caller's Kaggle key and Omnistack connection, sealed
 * by this server. Unlike the in-memory vault (ov1, gone on restart), a sealed token needs no storage:
 * the secrets travel inside it, encrypted with AES-256-GCM under a key derived from the server's
 * OMNI_TOKEN_SECRET. So it keeps working across restarts and deploys (Render's free plan restarts
 * often), and only this server (with that secret) can open it.
 *
 *   omt1.<base64url(iv 12 | tag 16 | ciphertext)>
 *   plaintext: {v:1, id, name, scopes, iat, exp, sec: {kaggle?, omnistack?}}
 *
 * - Without OMNI_TOKEN_SECRET a random secret is made at start: tokens then stop working on restart
 *   (info() reports persistent: false so the app can say so).
 * - Revoke one token by id (kept in DATA_DIR/revoked-tokens.json and OMNI_REVOKED_TOKENS), or all
 *   of them by changing OMNI_TOKEN_SECRET.
 * - Scopes: 'omnistack' and 'kaggle' use the secrets inside; 'server' (only an admin can mint it)
 *   lets the token use this server's own OMNISTACK_URL / OMNISTACK_KEY.
 */
import { createCipheriv, createDecipheriv, randomBytes, hkdfSync, timingSafeEqual, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { cleanSecrets } from './omnistack/vault.js';

export const TOKEN_PREFIX = 'omt1';
export const SCOPES = ['omnistack', 'kaggle', 'server'];
export const DEFAULT_DAYS = 30;
export const MAX_DAYS = 365;
const DAY = 86_400_000;

export const isSealedToken = (t) => typeof t === 'string' && t.startsWith(`${TOKEN_PREFIX}.`);

/** Constant-time compare of two strings (for the admin token). */
export function sameSecret(a, b) {
  if (!a || !b) return false;
  const x = createHash('sha256').update(String(a)).digest();
  const y = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(x, y);
}

export class TokenSealer {
  constructor({ secret = process.env.OMNI_TOKEN_SECRET, dataDir = null, revoked = process.env.OMNI_REVOKED_TOKENS, now = () => Date.now() } = {}) {
    this.persistent = Boolean(secret && String(secret).length >= 16);
    const raw = this.persistent ? String(secret) : randomBytes(32).toString('hex');
    this.key = Buffer.from(hkdfSync('sha256', raw, 'omniworkspace', 'omni-token-v1', 32));
    this.now = now;
    this.file = dataDir ? path.join(dataDir, 'revoked-tokens.json') : null;
    this.revoked = new Set(String(revoked || '').split(/[\s,]+/).filter(Boolean));
    if (this.file) {
      try {
        for (const id of JSON.parse(readFileSync(this.file, 'utf8'))) this.revoked.add(id);
      } catch {}
    }
  }

  /** Seal secrets into a token: {token, id, expiresAt}. */
  seal({ sec = {}, name = '', scopes = ['omnistack', 'kaggle'], days = DEFAULT_DAYS } = {}) {
    const d = Math.min(MAX_DAYS, Math.max(1, Math.round(Number(days) || DEFAULT_DAYS)));
    const iat = this.now();
    const body = {
      v: 1,
      id: randomBytes(9).toString('base64url'),
      name: String(name || 'my token').trim().slice(0, 60),
      scopes: [...new Set((Array.isArray(scopes) ? scopes : [scopes]).filter((s) => SCOPES.includes(s)))],
      iat,
      exp: iat + d * DAY,
      sec: cleanSecrets(sec),
    };
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.key, iv);
    c.setAAD(Buffer.from(TOKEN_PREFIX));
    const ct = Buffer.concat([c.update(JSON.stringify(body), 'utf8'), c.final()]);
    const token = `${TOKEN_PREFIX}.${Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url')}`;
    return { token, id: body.id, name: body.name, scopes: body.scopes, expiresAt: new Date(body.exp).toISOString() };
  }

  /** The token's contents, or null (not ours, tampered, expired or revoked). */
  open(token) {
    if (!isSealedToken(token) || token.length > 8000) return null;
    try {
      const buf = Buffer.from(token.slice(TOKEN_PREFIX.length + 1), 'base64url');
      if (buf.length < 29) return null;
      const d = createDecipheriv('aes-256-gcm', this.key, buf.subarray(0, 12));
      d.setAAD(Buffer.from(TOKEN_PREFIX));
      d.setAuthTag(buf.subarray(12, 28));
      const body = JSON.parse(Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8'));
      if (body.v !== 1 || !(body.exp > this.now()) || this.revoked.has(body.id)) return null;
      return { ...body, expiresAt: new Date(body.exp).toISOString() };
    } catch {
      return null;
    }
  }

  revoke(id) {
    if (!/^[A-Za-z0-9_-]{6,40}$/.test(String(id || ''))) return false;
    this.revoked.add(id);
    if (this.file) {
      try {
        mkdirSync(path.dirname(this.file), { recursive: true });
        writeFileSync(this.file, JSON.stringify([...this.revoked].slice(-5000)));
      } catch {}
    }
    return true;
  }

  info() {
    return { format: `${TOKEN_PREFIX}.…`, persistent: this.persistent, defaultDays: DEFAULT_DAYS, maxDays: MAX_DAYS, scopes: SCOPES };
  }
}
