/**
 * Optional relays for browsers (server edition), for AI providers, MCP servers and the Kaggle API,
 * when they refuse cross-origin requests. The relay is a pass-through: it never stores, logs or
 * inspects keys or bodies, forwards only an allowlist of headers, and talks only to the four fixed
 * AI hosts, Kaggle, or public MCP URLs (no private networks: SSRF guard). Omnistack has its own
 * route (omnistack/index.js).
 *
 *   ANY  /api/ai/relay/:provider/*                provider = anthropic | openai | grok | gemini
 *   POST /api/mcp/relay?url=<https MCP endpoint>
 *   POST /api/kaggle/relay/:service/:method      Kaggle API (api.kaggle.com/v1/<service>/<Method>)
 *   PUT  /api/kaggle/relay/upload?url=<signed>   a file to Kaggle's upload URL (Google Cloud Storage)
 *
 * Disable with RELAY_ENABLED=false.
 */
import express from 'express';
import cors from 'cors';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export const UPSTREAMS = {
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com/v1',
  grok: 'https://api.x.ai/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
};
const AI_HEADERS = ['content-type', 'accept', 'authorization', 'x-api-key', 'anthropic-version', 'anthropic-beta', 'x-goog-api-key'];
const MCP_HEADERS = ['content-type', 'accept', 'authorization', 'mcp-session-id', 'mcp-protocol-version', 'last-event-id'];
const KAGGLE_HEADERS = ['content-type', 'authorization'];
export const KAGGLE_API = 'https://api.kaggle.com/v1';
/** Kaggle upload URLs (from StartBlobUpload / StartSubmissionUpload) point at these hosts only. */
const KAGGLE_UPLOAD_HOSTS = /(^|\.)(googleapis\.com|kaggle\.com|kaggleusercontent\.com)$/;
const BACK_HEADERS = ['content-type', 'request-id', 'retry-after', 'mcp-session-id', 'x-request-id'];

const pick = (headers, names) => {
  const out = {};
  for (const n of names) {
    const v = headers[n];
    if (typeof v === 'string' && v) out[n] = v;
  }
  return out;
};

/** True for loopback, private, link-local, CGNAT, multicast and other non-public addresses. */
export function isPrivateAddress(ip) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v === '::' || v === '::1') return true;
  if (v.startsWith('::ffff:')) return isPrivateAddress(v.slice(7));
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v);
}

/** Validate an MCP URL: https (http only when allowed), public host, no credentials in the URL. */
export async function checkPublicUrl(raw, { allowHttp = false, resolve = lookup } = {}) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw Object.assign(new Error('url is not a valid URL'), { status: 400 });
  }
  if (!(u.protocol === 'https:' || (allowHttp && u.protocol === 'http:'))) throw Object.assign(new Error('only https URLs can be used'), { status: 400 });
  if (u.username || u.password) throw Object.assign(new Error('credentials in the URL are not allowed; use a bearer token'), { status: 400 });
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) throw Object.assign(new Error('private hosts cannot be relayed'), { status: 403 });
  const addrs = isIP(host) ? [{ address: host }] : await resolve(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw Object.assign(new Error('private hosts cannot be relayed'), { status: 403 });
  return u;
}

async function forward(res, fetchImpl, url, init) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 120_000);
  try {
    const r = await fetchImpl(url, { ...init, signal: ctrl.signal, redirect: 'manual' });
    res.status(r.status);
    for (const h of BACK_HEADERS) {
      const v = r.headers.get(h);
      if (v) res.set(h, v);
    }
    res.send(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    res.status(502).json({ error: `upstream unreachable: ${e.name === 'AbortError' ? 'timeout' : e.message}` });
  } finally {
    clearTimeout(t);
  }
}

/** Mount with app.use('/api/ai/relay', ai), app.use('/api/mcp/relay', mcp) and app.use('/api/kaggle/relay', kaggle). */
export function relayRouters({ origins = '*', fetchImpl = (...a) => fetch(...a), enabled = process.env.RELAY_ENABLED !== 'false', allowHttp = process.env.RELAY_ALLOW_HTTP === 'true', resolve, kaggleAuthFor = () => null } = {}) {
  const base = () => {
    const r = express.Router();
    // preflights here must allow the MCP headers (mcp-*): reflect them
    r.use(cors({ origin: origins, methods: ['GET', 'POST', 'PUT', 'DELETE'], exposedHeaders: ['mcp-session-id', 'request-id', 'retry-after'], maxAge: 600 }));
    r.use((req, res, next) => (enabled ? next() : res.status(404).json({ error: 'relay disabled' })));
    r.use(express.raw({ type: () => true, limit: '12mb' }));
    return r;
  };
  const ai = base();
  const mcp = base();
  const kaggle = base();

  // AI providers: fixed hosts only; the path after the provider name is passed through
  ai.all('/:provider/*rest', (req, res) => {
    const up = UPSTREAMS[req.params.provider];
    if (!up) return res.status(404).json({ error: `unknown provider ${req.params.provider}` });
    const rest = [].concat(req.params.rest).join('/');
    if (rest.split('/').some((seg) => seg === '..' || seg === '.')) return res.status(400).json({ error: 'bad path' });
    const q = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    const body = ['GET', 'HEAD'].includes(req.method) || !Buffer.isBuffer(req.body) || !req.body.length ? undefined : req.body;
    return forward(res, fetchImpl, `${up}/${rest}${q}`, { method: req.method, headers: pick(req.headers, AI_HEADERS), body });
  });

  // Kaggle: fixed host, service and method names only (e.g. kernels.KernelsApiService / SaveKernel)
  kaggle.put('/upload', async (req, res) => {
    try {
      const u = await checkPublicUrl(String(req.query.url || ''), { resolve });
      if (!KAGGLE_UPLOAD_HOSTS.test(u.hostname)) return res.status(403).json({ error: 'not a Kaggle upload URL' });
      return forward(res, fetchImpl, u.href, { method: 'PUT', headers: pick(req.headers, ['content-type']), body: Buffer.isBuffer(req.body) && req.body.length ? req.body : Buffer.alloc(0) });
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message });
    }
  });
  kaggle.post('/:service/:method', (req, res) => {
    const { service, method } = req.params;
    if (!/^[a-z]+\.[A-Za-z]+Service$/.test(service) || !/^[A-Z][A-Za-z]+$/.test(method)) return res.status(400).json({ error: 'not a Kaggle API method' });
    const body = Buffer.isBuffer(req.body) && req.body.length ? req.body : Buffer.from('{}');
    const headers = { 'content-type': 'application/json', 'user-agent': 'omni-workspace', ...pick(req.headers, KAGGLE_HEADERS) };
    // a sealed Omni token (Bearer omt1.…) stands in for the Kaggle key it holds
    const swapped = kaggleAuthFor(req);
    if (swapped === false) return res.status(401).json({ error: 'the Omni token is unknown, expired, revoked, or holds no Kaggle key' });
    if (swapped) headers.authorization = swapped;
    return forward(res, fetchImpl, `${KAGGLE_API}/${service}/${method}`, { method: 'POST', headers, body });
  });

  mcp.all('/', async (req, res) => {
    if (!['POST', 'GET', 'DELETE'].includes(req.method)) return res.status(405).json({ error: 'method not allowed' });
    try {
      const u = await checkPublicUrl(String(req.query.url || ''), { allowHttp, resolve });
      const body = req.method === 'POST' && Buffer.isBuffer(req.body) && req.body.length ? req.body : undefined;
      return forward(res, fetchImpl, u.href, { method: req.method, headers: pick(req.headers, MCP_HEADERS), body });
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message });
    }
  });
  return { ai, mcp, kaggle };
}
