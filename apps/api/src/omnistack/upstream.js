/**
 * The client for the owner's Omnistack REST API: the FastAPI server that the Kaggle notebooks
 * (omnistack-1-multimodal writes it, omnistack-2-rest-api runs it) publish through a tunnel URL.
 *
 *   POST /v1/generate      {text, outputs, tier, mode, files: [{name, data: base64}], media, wait_seconds}
 *                          200 with the answer, or 202 {job_id, poll} while the GPU queue works
 *   GET  /v1/jobs/{id}     the same answer once the job is done
 *   GET  /v1/usage         the key's limits and credits
 *   GET  /health           {status, queued, tiers, loaded}
 *   Authorization: Bearer omni_…  (keys are minted by the owner's admin key)
 *
 * Where the URL and key come from, first match wins: the caller (headers or the vault), then the
 * server's environment (OMNISTACK_URL, OMNISTACK_KEY). A caller-supplied URL must be public https
 * (SSRF guard); the server's own OMNISTACK_URL is trusted as configured, so a local mock or a LAN
 * server works for the operator.
 */
import { checkPublicUrl } from '../relay.js';

export const OUTPUTS = ['text', 'image', 'audio', 'video'];
export const TIERS = ['auto', 'light', 'medium', 'high', 'best'];
export const MODES = ['auto', 'fusion', 'vote', 'single'];
/** The upstream's own limits (api_server.py): files per request, MB per file. */
export const UPSTREAM_LIMITS = { files: 4, fileMB: 25, bodyMB: 60, maxTokens: 1024 };

export class UpstreamError extends Error {
  constructor(status, message, code = 'upstream') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const clean = (u) => String(u || '').trim().replace(/\/+$/, '');

/**
 * {url, key, trusted}: the caller's settings win over the server's environment. allowServer=false
 * (OMNI_ADMIN_TOKEN is set and the caller has no 'server' token) hides the server's own settings.
 */
export function upstreamConfig(sec = {}, env = process.env, { allowServer = true } = {}) {
  const own = sec.omnistack || {};
  if (!allowServer) {
    const url = clean(own.url);
    return { url, key: own.key || '', trusted: false, locked: Boolean(env.OMNISTACK_URL) && !url };
  }
  if (own.url || own.key) {
    // a caller may send only a key for the server's configured URL
    const url = clean(own.url || env.OMNISTACK_URL);
    return { url, key: own.key || (own.url ? '' : env.OMNISTACK_KEY || ''), trusted: !own.url || url === clean(env.OMNISTACK_URL) };
  }
  return { url: clean(env.OMNISTACK_URL), key: env.OMNISTACK_KEY || '', trusted: true };
}

/** Throws a 400/401/503 with a message a person can act on. */
export async function checkConfig(cfg, { resolve } = {}) {
  if (cfg.locked) throw new UpstreamError(401, 'this server\'s own Omnistack needs an Omni token with the "server" scope (Authorization: Bearer omt1.…, minted by the server admin), or send your own Omnistack URL and key', 'server_token_required');
  if (!cfg.url) throw new UpstreamError(503, 'Omnistack is not connected: set its URL (the tunnel URL notebook omnistack-2-rest-api prints) in AI Studio → Keys, or OMNISTACK_URL on the server', 'not_configured');
  if (!cfg.key) throw new UpstreamError(401, 'send your Omnistack API key (omni_…): header x-omnistack-key, the vault, or OMNISTACK_KEY on the server', 'no_key');
  if (!cfg.trusted) {
    try {
      await checkPublicUrl(cfg.url, resolve ? { resolve } : {});
    } catch (e) {
      throw new UpstreamError(400, `Omnistack URL: ${e.message}`, 'bad_url');
    }
  }
  return cfg;
}

/** One call to the upstream. Returns {status, data, headers}; never throws on HTTP status. */
export async function callUpstream(cfg, path, { method = 'GET', body, fetchImpl = (...a) => fetch(...a), timeoutMs = 95_000, auth = true } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers = { accept: 'application/json' };
    if (auth) headers.authorization = `Bearer ${cfg.key}`;
    let payload;
    if (body !== undefined) {
      payload = JSON.stringify(body);
      headers['content-type'] = 'application/json';
      headers['content-length'] = String(Buffer.byteLength(payload)); // the server requires it
    }
    // ngrok's free tunnel shows a browser warning page unless this header is sent
    headers['ngrok-skip-browser-warning'] = '1';
    const r = await fetchImpl(`${cfg.url}${path}`, { method, headers, body: payload, signal: ctrl.signal, redirect: 'error' });
    const text = await r.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { error: { code: 'not_json', message: `Omnistack answered with something that is not JSON (HTTP ${r.status}); is the tunnel URL right and the notebook running?` } };
    }
    return { status: r.status, data, headers: r.headers };
  } catch (e) {
    if (e.name === 'AbortError') throw new UpstreamError(504, 'Omnistack did not answer in time', 'timeout');
    throw new UpstreamError(502, `Omnistack is unreachable (${e.cause?.code || e.message}); is the Kaggle notebook running and the tunnel URL current?`, 'unreachable');
  } finally {
    clearTimeout(t);
  }
}

/** The upstream's error body -> a message (it sends {error: {code, message}}). */
export function upstreamMessage(data, status) {
  const e = data?.error;
  if (e && typeof e === 'object') return { code: e.code || 'upstream', message: e.message || `HTTP ${status}` };
  if (typeof data?.detail === 'string') return { code: 'upstream', message: data.detail };
  return { code: 'upstream', message: `Omnistack answered HTTP ${status}` };
}

/** The request body the upstream accepts, from loose caller fields. */
export function generateBody(fields = {}, files = []) {
  const list = Array.isArray(fields.outputs) ? fields.outputs : String(fields.outputs || 'text').split(/[\s,]+/);
  const outputs = [...new Set(list.map((o) => String(o).toLowerCase()).filter((o) => OUTPUTS.includes(o)))];
  const int = (v, lo, hi, d) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : d);
  const body = {
    text: String(fields.text ?? fields.prompt ?? '').slice(0, 20000),
    outputs: outputs.length ? outputs : ['text'],
    tier: TIERS.includes(fields.tier) ? fields.tier : 'auto',
    mode: MODES.includes(fields.mode) ? fields.mode : 'auto',
    max_tokens: int(fields.max_tokens ?? fields.maxTokens, 16, UPSTREAM_LIMITS.maxTokens, 300),
    language: /^[a-z]{2}$/.test(fields.language || '') ? fields.language : 'en',
    scenes: int(fields.scenes, 1, 6, 3),
    seed: int(fields.seed, 0, 2 ** 31, 0),
    media: 'base64', // the browser gets the bytes from us: no upstream URLs, no key in a link
    wait_seconds: int(fields.wait_seconds ?? fields.waitSeconds, 0, 90, 60),
    files: files.map((f) => ({ name: String(f.name || 'file').slice(0, 100), data: Buffer.from(f.data).toString('base64') })),
  };
  if (typeof fields.image_text === 'string' && fields.image_text.trim()) body.image_text = fields.image_text.slice(0, 200);
  if (/^[a-z]{2}_[a-z]+$/.test(fields.voice || '')) body.voice = fields.voice;
  for (const k of ['width', 'height']) if (fields[k] !== undefined) body[k] = int(fields[k], 512, 1280, 1024);
  if (fields.include_drafts === true || fields.include_drafts === 'true') body.include_drafts = true;
  return body;
}

/**
 * Send one request and wait for its answer, polling the job while the upstream queue works, until
 * `deadlineMs`. Returns {status: 200|202, data}; 202 means "still working, poll jobs/:id".
 */
export async function generate(cfg, body, { fetchImpl, deadlineMs = 85_000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => Date.now() } = {}) {
  const end = now() + deadlineMs;
  let r = await callUpstream(cfg, '/v1/generate', { method: 'POST', body, fetchImpl });
  while (r.status === 202 && r.data?.job_id && now() < end) {
    const wait = Math.min(Math.max(1, Number(r.headers?.get?.('retry-after')) || 3) * 1000, Math.max(0, end - now()));
    if (wait <= 0) break;
    await sleep(wait);
    r = await callUpstream(cfg, `/v1/jobs/${encodeURIComponent(r.data.job_id)}`, { fetchImpl });
  }
  return r;
}
