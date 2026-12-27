/**
 * Key setup and secret tokens: step by step, first the Kaggle key, then the Omnistack keys, then
 * one sealed Omni token that holds both (see tokens.js).
 *
 *   GET    /api/keys                     what this server offers (token format, persistent or not)
 *   POST   /api/keys/kaggle/check        {kaggle: {username, token | key}}
 *                                        -> {username, notebooks, omnistack: [{ref, title}]}
 *   POST   /api/keys/omnistack/find      {kaggle, notebook?: "owner/slug"}
 *                                        -> {notebook, status, url, foundIn, health}
 *   POST   /api/keys/omnistack/mint      {url, adminKey, name?} -> {key: "omni_…"} (shown once)
 *                                        the Omnistack server's own admin route /v1/admin/keys
 *   POST   /api/keys/token               {kaggle?, omnistack?, name?, days?, scopes?}
 *                                        -> 201 {token: "omt1.…", id, expiresAt, holds (masked)}
 *   POST   /api/keys/auto                {kaggle, adminKey? | omnistack: {key}?, notebook?, name?, days?}
 *                                        all steps in one call -> 201 {token, ready, steps, holds}
 *   GET    /api/keys/token               Authorization: Bearer omt1.… -> what it holds (masked)
 *   DELETE /api/keys/token               Authorization: Bearer omt1.… -> 204, revoked
 *   DELETE /api/keys/token/:id           Authorization: Bearer <OMNI_ADMIN_TOKEN> -> 204
 *
 * Use the token: Authorization: Bearer omt1.… on /api/omnistack (and x-omni-vault works too), and
 * on /api/kaggle/relay, where the server puts the Kaggle key from inside it.
 *
 * Nothing is stored except revoked token ids; keys are never logged or echoed (only masked), except
 * the one omni_… key a caller just minted with their own admin key.
 */
import express from 'express';
import cors from 'cors';
import { rateLimit } from './ratelimit.js';
import { cleanSecrets, describeSecrets, mask } from './omnistack/vault.js';
import { sameSecret, isSealedToken } from './tokens.js';
import { checkKaggle, findOmnistackUrl, KaggleError } from './kaggle.js';
import { UpstreamError, callUpstream, checkConfig, upstreamMessage } from './omnistack/upstream.js';

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const bearer = (req) => /^bearer\s+(\S+)$/i.exec(req.get('authorization') || '')?.[1] || '';

/** The first omni_… key anywhere in an admin answer ({key}, {api_key}, {data: {key}}, …). */
export function findOmniKey(data, depth = 0) {
  if (typeof data === 'string') return /^omni_[\w-]{8,}$/.test(data) ? data : null;
  if (!data || typeof data !== 'object' || depth > 4) return null;
  for (const v of Object.values(data)) {
    const k = findOmniKey(v, depth + 1);
    if (k) return k;
  }
  return null;
}

export function keysRouter({ origins = '*', tokens, env = process.env, kaggleFetch = (...a) => fetch(...a), omnistackFetch = (...a) => fetch(...a), resolve, rate = Number(process.env.KEYS_RATE_LIMIT || 30) } = {}) {
  const r = express.Router();
  r.use(cors({ origin: origins, methods: ['GET', 'POST', 'DELETE'], allowedHeaders: ['content-type', 'authorization'], maxAge: 600 }));
  r.use(rateLimit({ windowMs: 60_000, max: rate }));
  r.use(express.json({ limit: '32kb' }));
  const fail = (res, e) => {
    const known = e instanceof HttpError || e instanceof KaggleError || e instanceof UpstreamError;
    if (!known) console.error('keys:', e.message); // messages only: never keys
    res.status(known ? e.status : 500).json({ error: known ? e.message : 'internal error', ...(e.code ? { code: e.code } : {}) });
  };
  const isAdmin = (req) => Boolean(env.OMNI_ADMIN_TOKEN) && sameSecret(bearer(req), env.OMNI_ADMIN_TOKEN);
  /** Kaggle creds from the body, else from a sealed token in Authorization. */
  const kaggleOf = (req) => {
    const k = cleanSecrets({ kaggle: req.body?.kaggle }).kaggle;
    if (k) return k;
    const t = bearer(req);
    const o = isSealedToken(t) ? tokens.open(t) : null;
    if (o?.sec?.kaggle) return o.sec.kaggle;
    throw new HttpError(400, 'send kaggle: {username, token} (Kaggle API token) or {username, key} (kaggle.json)', 'no_kaggle_key');
  };
  /** An Omnistack URL a caller sent: public https, unless it is this server's own OMNISTACK_URL. */
  const omnistackAt = async (url, key = 'x') => {
    const u = String(url || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(u)) throw new HttpError(400, 'send url: the Omnistack tunnel URL (https://…)', 'bad_url');
    return checkConfig({ url: u, key, trusted: u === String(env.OMNISTACK_URL || '').replace(/\/+$/, '') }, { resolve });
  };

  r.get('/', (req, res) => {
    res.json({
      name: 'omni keys',
      steps: ['1. POST /api/keys/kaggle/check', '2. POST /api/keys/omnistack/find, then /api/keys/omnistack/mint (or paste an omni_… key)', '3. POST /api/keys/token', 'or all at once: POST /api/keys/auto'],
      tokens: tokens.info(),
      admin: Boolean(env.OMNI_ADMIN_TOKEN),
      serverOmnistack: Boolean(env.OMNISTACK_URL),
      use: { omnistack: 'Authorization: Bearer omt1.… on /api/omnistack', kaggle: 'Authorization: Bearer omt1.… on /api/kaggle/relay/:service/:method' },
    });
  });

  r.post('/kaggle/check', async (req, res) => {
    try {
      res.json({ ok: true, ...(await checkKaggle(kaggleOf(req), { fetchImpl: kaggleFetch })) });
    } catch (e) {
      fail(res, e);
    }
  });

  r.post('/omnistack/find', async (req, res) => {
    try {
      const f = await findOmnistackUrl(kaggleOf(req), req.body?.notebook, { fetchImpl: kaggleFetch });
      let health = null;
      if (f.url) {
        try {
          const up = await callUpstream(await omnistackAt(f.url), '/health', { fetchImpl: omnistackFetch, auth: false, timeoutMs: 15_000 });
          health = up.status === 200 ? up.data : { error: upstreamMessage(up.data, up.status).message };
        } catch (e) {
          health = { error: e.message };
        }
      }
      res.json({ ...f, health, ...(f.url ? {} : { hint: 'No tunnel URL in the notebook\'s latest output. Kaggle publishes output when a version finishes; while the server runs, copy the URL it prints and paste it.' }) });
    } catch (e) {
      fail(res, e);
    }
  });

  r.post('/omnistack/mint', async (req, res) => {
    try {
      const adminKey = String(req.body?.adminKey || '').trim();
      if (!adminKey) throw new HttpError(400, 'send adminKey: the Omnistack server\'s admin key (it is used for this call only, never kept)', 'no_admin_key');
      const cfg = await omnistackAt(req.body?.url, adminKey);
      const name = String(req.body?.name || 'omni workspace').slice(0, 60);
      const up = await callUpstream(cfg, '/v1/admin/keys', { method: 'POST', body: { name }, fetchImpl: omnistackFetch, timeoutMs: 30_000 });
      if (up.status >= 400) {
        const m = upstreamMessage(up.data, up.status);
        throw new HttpError(up.status === 403 || up.status === 401 ? 401 : up.status, `Omnistack refused: ${m.message}`, m.code);
      }
      const key = findOmniKey(up.data);
      if (!key) throw new HttpError(502, 'Omnistack answered, but with no omni_… key in it', 'no_key_in_answer');
      res.status(201).json({ key, masked: mask(key), name, note: 'shown once: save it now (step 3 seals it into your Omni token)' });
    } catch (e) {
      fail(res, e);
    }
  });

  r.post('/token', (req, res) => {
    try {
      const b = req.body || {};
      const sec = cleanSecrets({ kaggle: b.kaggle, omnistack: b.omnistack });
      const scopes = Array.isArray(b.scopes) ? b.scopes : ['omnistack', 'kaggle'];
      if (scopes.includes('server') && !isAdmin(req)) throw new HttpError(403, 'the "server" scope needs the server admin token (Authorization: Bearer <OMNI_ADMIN_TOKEN>)', 'admin_required');
      if (!sec.kaggle && !sec.omnistack && !scopes.includes('server')) throw new HttpError(400, 'send kaggle: {username, token} and/or omnistack: {url, key}', 'nothing_to_seal');
      const t = tokens.seal({ sec, name: b.name, scopes, days: b.days });
      res.status(201).json({ ...t, holds: describeSecrets(sec), persistent: tokens.persistent, use: 'Authorization: Bearer <token>' });
    } catch (e) {
      fail(res, e);
    }
  });

  /**
   * Everything in one call: the Kaggle key (+ optionally the Omnistack admin key or an omni_… key)
   * in, a ready token out. Steps: check Kaggle -> find the URL -> make an omni_… key (with the admin
   * key, when no key was sent) -> seal the token. Each step reports {step, ok, detail}.
   */
  r.post('/auto', async (req, res) => {
    const steps = [];
    const note = (step, ok, detail) => steps.push({ step, ok, detail });
    try {
      const b = req.body || {};
      const kaggle = kaggleOf(req);
      const checked = await checkKaggle(kaggle, { fetchImpl: kaggleFetch });
      const notebook = b.notebook || checked.omnistack.find((n) => /rest-api/i.test(n.ref))?.ref || checked.omnistack[0]?.ref;
      note('kaggle', true, `key works for ${checked.username}; ${checked.omnistack.length} Omnistack notebook(s)`);

      let url = String(b.url || '').trim().replace(/\/+$/, '');
      let health = null;
      if (!url) {
        const f = await findOmnistackUrl(kaggle, notebook, { fetchImpl: kaggleFetch });
        url = f.url || '';
        note('url', Boolean(url), url ? `${url} (from ${f.foundIn} of ${f.notebook})` : `not in the latest output of ${f.notebook}; the token will look again on each call`);
      } else note('url', true, `${url} (sent)`);
      if (url) {
        try {
          const up = await callUpstream(await omnistackAt(url), '/health', { fetchImpl: omnistackFetch, auth: false, timeoutMs: 15_000 });
          health = up.status === 200 ? up.data : null;
          note('health', Boolean(health), health ? `answers: tiers ${(health.tiers || []).join(', ')}` : `HTTP ${up.status}`);
        } catch (e) {
          note('health', false, e.message);
        }
      }

      let key = String(b.omnistack?.key || b.key || '').trim();
      let minted = null;
      if (!key && b.adminKey && url && !/…/.test(b.adminKey)) {
        const up = await callUpstream(await omnistackAt(url, String(b.adminKey).trim()), '/v1/admin/keys', { method: 'POST', body: { name: String(b.name || 'omni workspace').slice(0, 60) }, fetchImpl: omnistackFetch, timeoutMs: 30_000 });
        key = up.status < 400 ? findOmniKey(up.data) || '' : '';
        minted = Boolean(key);
        note('omni key', minted, minted ? `made ${mask(key)} with the admin key (sealed into the token)` : `Omnistack refused: ${upstreamMessage(up.data, up.status).message}`);
      } else note('omni key', Boolean(key), key ? `${mask(key)} (sent)` : 'none: send omnistack.key, or adminKey to make one');

      const sec = cleanSecrets({ kaggle, omnistack: { url: url || undefined, key: key || undefined, notebook } });
      const t = tokens.seal({ sec, name: b.name || 'auto', days: b.days });
      note('token', true, `sealed until ${t.expiresAt.slice(0, 10)}`);
      res.status(201).json({ ...t, ready: Boolean(key) && (Boolean(url) || Boolean(notebook)), steps, holds: describeSecrets(sec), health, persistent: tokens.persistent, use: 'Authorization: Bearer <token>' });
    } catch (e) {
      if (e instanceof KaggleError) note('kaggle', false, e.message);
      const known = e instanceof HttpError || e instanceof KaggleError || e instanceof UpstreamError;
      res.status(known ? e.status : 500).json({ error: known ? e.message : 'internal error', ...(e.code ? { code: e.code } : {}), steps });
    }
  });

  r.get('/token', (req, res) => {
    const o = tokens.open(bearer(req));
    if (!o) return res.status(401).json({ error: 'send Authorization: Bearer omt1.… (a token that is current, not revoked)', code: 'bad_token' });
    res.json({ id: o.id, name: o.name, scopes: o.scopes, issuedAt: new Date(o.iat).toISOString(), expiresAt: o.expiresAt, holds: describeSecrets(o.sec) });
  });

  r.delete('/token', (req, res) => {
    const o = tokens.open(bearer(req));
    if (!o) return res.status(401).json({ error: 'send Authorization: Bearer omt1.… to revoke it', code: 'bad_token' });
    tokens.revoke(o.id);
    res.status(204).end();
  });

  r.delete('/token/:id', (req, res) => {
    if (!isAdmin(req)) return res.status(403).json({ error: 'needs the server admin token', code: 'admin_required' });
    return tokens.revoke(req.params.id) ? res.status(204).end() : res.status(400).json({ error: 'not a token id' });
  });
  return r;
}
