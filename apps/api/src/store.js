/**
 * Workspace store: one JSON file per workspace in DATA_DIR, with an in-memory cache.
 * Documents hold rules (omni tables, stroke rules), never raw datasets: raw CSV sent by a client
 * is encoded to rules before it is written.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ID_RE = /^[A-Za-z0-9_-]{6,40}$/;

export function newId(bytes = 9) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function safeEqual(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export class WorkspaceStore {
  constructor(dir, { maxCache = 200 } = {}) {
    this.dir = dir;
    this.cache = new Map();
    this.maxCache = maxCache;
    this.ready = dir ? fs.mkdir(dir, { recursive: true }) : Promise.resolve();
  }

  static validId(id) {
    return ID_RE.test(id);
  }

  _file(id) {
    return path.join(this.dir, `${id}.json`);
  }

  _remember(id, rec) {
    this.cache.delete(id);
    this.cache.set(id, rec);
    while (this.cache.size > this.maxCache) this.cache.delete(this.cache.keys().next().value);
  }

  async _read(id) {
    if (!WorkspaceStore.validId(id)) return null;
    if (this.cache.has(id)) return this.cache.get(id);
    if (!this.dir) return null;
    try {
      const rec = JSON.parse(await fs.readFile(this._file(id), 'utf8'));
      this._remember(id, rec);
      return rec;
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  }

  async _write(id, rec) {
    this._remember(id, rec);
    if (!this.dir) return;
    await this.ready;
    const tmp = `${this._file(id)}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(rec));
    await fs.rename(tmp, this._file(id));
  }

  async create(doc) {
    const id = newId();
    const token = newId(18);
    const now = new Date().toISOString();
    const rec = { id, tokenHash: hashToken(token), createdAt: now, updatedAt: now, version: 1, doc };
    await this._write(id, rec);
    return { id, token, version: 1, createdAt: now };
  }

  async get(id) {
    const rec = await this._read(id);
    if (!rec) return null;
    const { tokenHash, ...pub } = rec;
    return pub;
  }

  async authorize(id, token) {
    const rec = await this._read(id);
    if (!rec) return { rec: null, ok: false };
    return { rec, ok: !!token && safeEqual(rec.tokenHash, hashToken(token)) };
  }

  async update(id, token, doc, baseVersion) {
    const { rec, ok } = await this.authorize(id, token);
    if (!rec) return { status: 404 };
    if (!ok) return { status: 403 };
    if (baseVersion !== undefined && baseVersion !== rec.version) return { status: 409, version: rec.version };
    const next = { ...rec, doc, version: rec.version + 1, updatedAt: new Date().toISOString() };
    await this._write(id, next);
    return { status: 200, version: next.version, updatedAt: next.updatedAt };
  }

  async remove(id, token) {
    const { rec, ok } = await this.authorize(id, token);
    if (!rec) return 404;
    if (!ok) return 403;
    this.cache.delete(id);
    if (this.dir) await fs.rm(this._file(id), { force: true });
    return 204;
  }
}
