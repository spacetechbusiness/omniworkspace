/**
 * Omnistack: the owner's multimodal model, served from Kaggle, behind this API. Send text with up
 * to four files (pictures, audio, video, text); ask for any of text, image, audio and video back.
 * This server forwards to the owner's Omnistack REST API (see upstream.js) and returns the answer
 * with the media inline (base64), so a browser never needs the upstream URL or key in a link.
 *
 *   GET    /api/omnistack            what this server offers, and whether Omnistack is connected
 *   GET    /api/omnistack/health     the upstream's health (tiers, queue)
 *   GET    /api/omnistack/usage      the key's limits and credits today
 *   POST   /api/omnistack            the request: JSON or multipart/form-data
 *                                    {text, outputs: ["text","image","audio","video"], tier, mode,
 *                                     max_tokens, language, voice, scenes, image_text, files}
 *                                    200 the answer | 202 {job_id, poll} while the GPU queue works
 *   GET    /api/omnistack/jobs/:id   a queued answer
 *   POST   /api/omnistack/vault      {omnistack: {url, key}, ttlSec} -> {token}; send it as x-omni-vault
 *   GET    /api/omnistack/vault      what the vault holds (masked) and until when
 *   DELETE /api/omnistack/vault      wipe it now
 *
 * The URL and key come from the caller (x-omnistack-url / x-omnistack-key headers, or the vault)
 * or from the server (OMNISTACK_URL / OMNISTACK_KEY). They are used for that request only, never
 * written to disk or logs, and never echoed back.
 */
import express from 'express';
import cors from 'cors';
import Busboy from 'busboy';
import { rateLimit } from '../ratelimit.js';
import { Vault, VAULT_HEADER, cleanSecrets, describeSecrets } from './vault.js';
import { OUTPUTS, TIERS, MODES, UPSTREAM_LIMITS, UpstreamError, upstreamConfig, checkConfig, callUpstream, upstreamMessage, generateBody, generate } from './upstream.js';

const MB = 1024 * 1024;
export const LIMITS = {
  files: UPSTREAM_LIMITS.files,
  fileBytes: Math.min(Number(process.env.OMNISTACK_MAX_FILE_MB || UPSTREAM_LIMITS.fileMB), UPSTREAM_LIMITS.fileMB) * MB,
  totalBytes: Number(process.env.OMNISTACK_MAX_TOTAL_MB || 40) * MB, // all files of one request together (base64 grows it by a third)
  textChars: 20_000,
};
export const URL_HEADER = 'x-omnistack-url';
export const KEY_HEADER = 'x-omnistack-key';
const ALLOWED_HEADERS = ['content-type', VAULT_HEADER, URL_HEADER, KEY_HEADER];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** multipart/form-data -> { fields, files: [{ field, name, mime, data }] } */
function readMultipart(req) {
  return new Promise((resolve, reject) => {
    let bb;
    try {
      bb = Busboy({ headers: req.headers, limits: { files: LIMITS.files, fileSize: LIMITS.fileBytes, fields: 40, fieldSize: 256 * 1024 } });
    } catch (e) {
      return reject(new HttpError(400, e.message));
    }
    const fields = {};
    const files = [];
    let failed = null;
    let total = 0;
    bb.on('field', (name, val) => {
      fields[name] = val;
    });
    bb.on('file', (field, stream, info) => {
      const slot = files.length;
      files.push(null);
      const chunks = [];
      stream.on('data', (d) => {
        total += d.length;
        if (total > LIMITS.totalBytes) {
          failed = new HttpError(413, `all files together can be at most ${LIMITS.totalBytes / MB} MB`);
          stream.resume();
          return;
        }
        chunks.push(d);
      });
      stream.on('limit', () => {
        failed = new HttpError(413, `each file can be at most ${LIMITS.fileBytes / MB} MB`);
      });
      stream.on('end', () => {
        files[slot] = { field, name: info.filename || '', mime: info.mimeType || '', data: Buffer.concat(chunks) };
      });
    });
    bb.on('filesLimit', () => {
      failed = new HttpError(413, `at most ${LIMITS.files} files per request`);
    });
    bb.on('error', (e) => reject(new HttpError(400, e.message)));
    bb.on('close', () => (failed ? reject(failed) : resolve({ fields, files: files.filter((f) => f?.data?.length) })));
    req.pipe(bb);
  });
}

/** JSON body -> the same shape; files: [{ name, mime, data: base64 }] */
function readJson(body = {}) {
  const { files = [], ...fields } = body || {};
  if (!Array.isArray(files)) throw new HttpError(400, 'files must be a list of {name, mime, data (base64)}');
  if (files.length > LIMITS.files) throw new HttpError(413, `at most ${LIMITS.files} files per request`);
  const out = {
    fields,
    files: files.map((f, i) => {
      if (!f || typeof f.data !== 'string') throw new HttpError(400, `files[${i}].data must be base64 text`);
      const data = Buffer.from(f.data.replace(/^data:[^,]*,/, ''), 'base64');
      if (data.length > LIMITS.fileBytes) throw new HttpError(413, `each file can be at most ${LIMITS.fileBytes / MB} MB`);
      return { field: 'files', name: String(f.name || ''), mime: String(f.mime || f.type || ''), data };
    }).filter((f) => f.data.length),
  };
  if (out.files.reduce((n, f) => n + f.data.length, 0) > LIMITS.totalBytes) throw new HttpError(413, `all files together can be at most ${LIMITS.totalBytes / MB} MB`);
  return out;
}
/** The caller's Omnistack connection: the vault (x-omni-vault) plus headers (headers win). */
export function callerSecrets(req, vault) {
  let sec = {};
  const token = req.get(VAULT_HEADER);
  if (token) {
    const v = vault.open(token);
    if (!v) throw new HttpError(401, 'the vault token is unknown or expired; create a new one with POST /api/omnistack/vault');
    sec = v;
  }
  const h = cleanSecrets({ omnistack: { url: req.get(URL_HEADER), key: req.get(KEY_HEADER) } });
  return { omnistack: { ...(sec.omnistack || {}), ...(h.omnistack || {}) } };
}

/** The upstream answer as we return it: our own poll URL, nothing that points at the upstream. */
export function present(data, status) {
  if (!data || typeof data !== 'object') return data;
  const { poll: _poll, ...rest } = data;
  if (status === 202 && rest.job_id) return { ...rest, poll: `/api/omnistack/jobs/${rest.job_id}` };
  return rest;
}

export function omnistackRouter({ origins = '*', fetchImpl = (...a) => fetch(...a), vault = new Vault(), env = process.env, resolve, enabled = process.env.OMNISTACK_ENABLED !== 'false', rate = Number(process.env.OMNISTACK_RATE_LIMIT || 30), deadlineMs = 85_000 } = {}) {
  const r = express.Router();
  r.use(cors({ origin: origins, methods: ['GET', 'POST', 'DELETE'], allowedHeaders: ALLOWED_HEADERS, maxAge: 600 }));
  r.use((req, res, next) => (enabled ? next() : res.status(404).json({ error: 'omnistack is turned off on this server' })));
  const small = express.json({ limit: '64kb' });
  const fail = (res, e) => {
    const known = e instanceof HttpError || e instanceof UpstreamError;
    if (!known) console.error('omnistack:', e.message); // messages only: never keys or bodies
    res.status(known ? e.status : 500).json({ error: known ? e.message : 'internal error', ...(e.code ? { code: e.code } : {}) });
  };
  const connect = async (req) => checkConfig(upstreamConfig(callerSecrets(req, vault), env), { resolve });
  /** Pass an upstream answer on: its status, its error as {error, code}. */
  const relay = (res, up) => {
    if (up.status >= 400) {
      const m = upstreamMessage(up.data, up.status);
      const ra = up.headers?.get?.('retry-after');
      if (ra) res.set('Retry-After', ra);
      return res.status(up.status === 401 ? 401 : up.status).json({ error: m.message, code: m.code });
    }
    if (up.status === 202) res.set('Retry-After', up.headers?.get?.('retry-after') || '5');
    res.status(up.status).json(present(up.data, up.status));
  };

  r.get('/', (req, res) => {
    let cfg = { url: '', key: '' };
    try {
      cfg = upstreamConfig(callerSecrets(req, vault), env);
    } catch {}
    res.json({
      name: 'omnistack',
      engine: 'Omnistack on Kaggle (the owner\'s own model, served by the omnistack-2-rest-api notebook)',
      connected: { url: Boolean(cfg.url), key: Boolean(cfg.key), from: env.OMNISTACK_URL && cfg.url === String(env.OMNISTACK_URL).replace(/\/+$/, '') ? 'server' : cfg.url ? 'caller' : null },
      inputs: ['text', 'image', 'audio', 'video', 'text file'],
      outputs: OUTPUTS,
      tiers: TIERS,
      modes: MODES,
      limits: { files: LIMITS.files, fileMB: LIMITS.fileBytes / MB, totalMB: LIMITS.totalBytes / MB, textChars: LIMITS.textChars },
      keys: { vault: VAULT_HEADER, headers: [URL_HEADER, KEY_HEADER] },
    });
  });

  r.get('/health', async (req, res) => {
    try {
      const cfg = await connect(req);
      relay(res, await callUpstream(cfg, '/health', { fetchImpl, auth: false, timeoutMs: 20_000 }));
    } catch (e) {
      fail(res, e);
    }
  });

  r.get('/usage', async (req, res) => {
    try {
      relay(res, await callUpstream(await connect(req), '/v1/usage', { fetchImpl, timeoutMs: 20_000 }));
    } catch (e) {
      fail(res, e);
    }
  });

  r.post('/vault', small, (req, res) => {
    const sec = cleanSecrets(req.body || {});
    if (!sec.omnistack) return res.status(400).json({ error: 'send omnistack: {url: "https://…", key: "omni_…"}' });
    try {
      const v = vault.put(sec, req.body?.ttlSec);
      res.status(201).json({ token: v.token, expiresAt: v.expiresAt, holds: describeSecrets(sec), header: VAULT_HEADER });
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message });
    }
  });
  r.get('/vault', (req, res) => {
    const v = vault.open(req.get(VAULT_HEADER));
    if (!v) return res.status(404).json({ error: 'no such vault (unknown or expired)' });
    res.json({ holds: describeSecrets(v), expiresAt: v.expiresAt });
  });
  r.delete('/vault', (req, res) => (vault.remove(req.get(VAULT_HEADER)) ? res.status(204).end() : res.status(404).json({ error: 'no such vault (unknown or expired)' })));

  r.get('/jobs/:id', async (req, res) => {
    try {
      if (!/^[a-f0-9]{8,64}$/.test(req.params.id)) throw new HttpError(400, 'not a job id');
      relay(res, await callUpstream(await connect(req), `/v1/jobs/${req.params.id}`, { fetchImpl, timeoutMs: 30_000 }));
    } catch (e) {
      fail(res, e);
    }
  });

  r.post('/', rateLimit({ windowMs: 60_000, max: rate }), express.json({ limit: `${Math.ceil((LIMITS.totalBytes * 1.4) / MB)}mb` }), async (req, res) => {
    try {
      const input = req.is('multipart/form-data') ? await readMultipart(req) : readJson(req.body);
      const f = { ...input.fields };
      if (typeof f.outputs === 'string' && f.outputs.trim().startsWith('[')) {
        try {
          f.outputs = JSON.parse(f.outputs);
        } catch {}
      }
      const body = generateBody(f, input.files);
      if (!body.text.trim() && !body.files.length) throw new HttpError(400, 'send text and/or files');
      const cfg = await connect(req);
      relay(res, await generate(cfg, body, { fetchImpl, deadlineMs }));
    } catch (e) {
      fail(res, e);
    }
  });
  return r;
}
