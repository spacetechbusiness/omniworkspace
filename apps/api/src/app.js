/**
 * Omni Workspace REST API (Express 5). Render-ready: binds PORT, health check at /api/health.
 * With a built web app (webDir) it also serves the full app at / from the same service.
 *
 *   GET  /api/health                       status, version, uptime
 *   GET  /api/guarantees                   exact vs estimate table + where normal structures win
 *   POST /api/omni/encode    {values}      raw numbers -> rules (compact payload) + stats
 *   POST /api/omni/decode    {payload}     rules -> numbers
 *   POST /api/omni/query     {payload|values|spec, op, args}  closed-form queries
 *   POST /api/table/encode   {csv} | text/csv   CSV -> rule table + compression stats
 *   POST /api/table/decode   {table}       rule table -> CSV
 *   POST /api/table/analyze  {table|csv}   per-column statistics from the rules
 *   POST /api/virtual        {spec, from, count}  window + stats of a virtual (10^12-row) column
 *   POST /api/command        {text, columns}      voice / typed command -> intent
 *   POST /api/workspaces                   create  -> {id, token}
 *   GET  /api/workspaces/:id               read
 *   PUT  /api/workspaces/:id               update (x-omni-token, optional If-Match version)
 *   DELETE /api/workspaces/:id             delete (x-omni-token)
 *   ANY  /api/ai/relay/:provider/*         pass-through to Anthropic, OpenAI, xAI or Gemini (your key, never stored)
 *   POST /api/mcp/relay?url=               pass-through to a public MCP server (SSRF-guarded)
 *   POST /api/kaggle/relay/:service/:method  Kaggle API pass-through (your token, never stored)
 *   PUT  /api/kaggle/relay/upload?url=       file upload to a Kaggle signed URL
 *   GET  /api/omnistack                    Omnistack: what this server offers, connected or not
 *   GET  /api/omnistack/health|usage       the Kaggle Omnistack server's health, the key's credits
 *   POST /api/omnistack                    text + images, audio, video in -> text, image, audio, video out
 *   GET  /api/omnistack/jobs/:id           an answer still in the Kaggle GPU queue
 *   POST|GET|DELETE /api/omnistack/vault   short-lived encrypted vault for the Omnistack URL + key
 *   GET  /api/keys                         key setup: Kaggle key -> Omnistack URL + key -> one Omni token
 *   POST /api/keys/kaggle/check            check a Kaggle key, list its Omnistack notebooks
 *   POST /api/keys/omnistack/find          the Omnistack tunnel URL from the notebook's output on Kaggle
 *   POST /api/keys/omnistack/mint          a new omni_… key, made with the Omnistack server's admin key
 *   POST|GET|DELETE /api/keys/token        sealed secret token omt1.… (create, inspect, revoke)
 *   GET  /api/web/search?q=              web search for the app's agents (cached, rate-limited)
 *   GET  /api/web/read?url=                a public page as plain text
 *   GET  /api/discover?url=|q=             MCP / UTCP endpoints at a link, or in the MCP registry
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import {
  MultiOmni,
  encodeNumbers,
  payloadToMulti,
  multiToPayload,
  encodeTable,
  decodeTable,
  tableColumns,
  virtualColumn,
  describe,
  histogram,
  trend,
  forecast,
  correlation,
  groupBy,
  sampleBuckets,
  GUARANTEES,
  WHERE_NORMAL_WINS,
  VERSION,
} from '@omni/multiomni';
import { parseCommand } from '@omni/hands-voice';
import { WorkspaceStore } from './store.js';
import { rateLimit } from './ratelimit.js';
import { relayRouters } from './relay.js';
import { omnistackRouter } from './omnistack/index.js';
import { webRouter } from './web.js';
import { keysRouter } from './keys.js';
import { TokenSealer, isSealedToken } from './tokens.js';
import { kaggleAuth } from './kaggle.js';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const bad = (msg) => new HttpError(400, msg);
const MAX_VALUES = 2_000_000;
const MAX_WINDOW = 10_000;

function toMulti(body) {
  if (body.payload) return payloadToMulti(body.payload);
  if (body.spec) return virtualColumn(body.spec);
  if (Array.isArray(body.values)) {
    if (body.values.length > MAX_VALUES) throw new HttpError(413, `at most ${MAX_VALUES} values`);
    return MultiOmni.fromValues(body.values);
  }
  throw bad('send payload, spec or values');
}

const int = (x, name) => {
  const n = Number(x);
  if (!Number.isSafeInteger(n)) throw bad(`${name} must be an integer`);
  return n;
};

/** One query on a MultiOmni. Every op is a few closed-form steps per segment. */
export function runQuery(m, op, args = {}) {
  const N = m.length;
  const i = args.from !== undefined ? int(args.from, 'from') : 0;
  const j = args.to !== undefined ? int(args.to, 'to') : N;
  switch (op) {
    case 'rangeSum':
    case 'sum':
      return { value: m.rangeSum(i, j, args.p ? int(args.p, 'p') : 1), exact: String(m.rangeSumExact(i, j, args.p ? int(args.p, 'p') : 1)) };
    case 'total':
      return { value: m.total(args.p ? int(args.p, 'p') : 1) };
    case 'mean':
      return { value: m.mean(i, j) };
    case 'variance':
      return { value: m.variance(i, j) };
    case 'std':
      return { value: m.std(i, j) };
    case 'min':
      return { value: m.rangeMinMax(i, j)[0] };
    case 'max':
      return { value: m.rangeMinMax(i, j)[1] };
    case 'count':
      return { value: Math.max(0, Math.min(N, j) - Math.max(0, i)) };
    case 'median':
      return { value: m.median() };
    case 'quantile':
      return { value: m.quantile(Number(args.q ?? 0.5)) };
    case 'kth':
      return { value: m.kthSmallest(int(args.k, 'k')) };
    case 'countLE':
      return { value: m.countLE(args.x) };
    case 'indexOf':
      return { value: m.indexOf(args.v) };
    case 'value':
      return { value: m.value(int(args.i, 'i')) };
    case 'window': {
      const count = Math.min(MAX_WINDOW, int(args.count ?? 100, 'count'));
      return { from: i, values: m.window(i, i + count) };
    }
    case 'describe':
      return describe(m);
    case 'histogram':
      return histogram(m, Math.min(200, int(args.bins ?? 20, 'bins')));
    case 'trend':
      return trend(m);
    case 'forecast':
      return forecast(m, Math.min(1000, int(args.k ?? 10, 'k')));
    case 'buckets':
      return { buckets: sampleBuckets(m, Math.min(2000, int(args.buckets ?? 100, 'buckets')), i, j) };
    case 'segments':
      return { segments: m.describeSegments(200) };
    default:
      throw bad(`unknown op ${op}`);
  }
}

/** Replace raw data in a workspace document by rules before it is stored. */
export function rulesOnly(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw bad('workspace document must be an object');
  const out = { ...doc };
  if (out.datasets && typeof out.datasets === 'object') {
    const ds = {};
    for (const [id, d] of Object.entries(out.datasets)) {
      if (d && typeof d.csv === 'string') {
        const { table } = encodeTable(d.csv);
        const { csv, ...rest } = d;
        ds[id] = { ...rest, table };
      } else if (d && Array.isArray(d.values)) {
        const { values, ...rest } = d;
        ds[id] = { ...rest, payload: encodeNumbers(values) };
      } else ds[id] = d;
    }
    out.datasets = ds;
  }
  return out;
}

/**
 * CORS_ORIGIN -> what the cors package accepts: '*' (any origin), or a list of exact origins and
 * wildcard ones such as https://*.netlify.app (one subdomain label, e.g. deploy previews).
 */
export function parseOrigins(spec = '*') {
  if (!spec || spec.trim() === '*') return '*';
  return spec
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .map((o) => (o.includes('*') ? new RegExp(`^${o.split('*').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[a-z0-9-]+')}$`, 'i') : o));
}

/** A built web app folder (has index.html), or null. */
export function findWebDir(candidates) {
  for (const dir of candidates) if (dir && existsSync(path.join(dir, 'index.html'))) return path.resolve(dir);
  return null;
}

/**
 * The built web app, served next to the API from one Render service (same origin, so no CORS and
 * no API URL to configure). Hashed /assets/ are cached for a year; everything else revalidates.
 * Unknown paths without a file extension get index.html (client-side routes, ?ws= share links).
 */
function serveWeb(app, webDir) {
  const index = path.join(webDir, 'index.html');
  const webHeaders = (res) =>
    res.set({
      'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=()',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'SAMEORIGIN',
    });
  app.use(
    express.static(webDir, {
      index: false,
      setHeaders(res, file) {
        webHeaders(res);
        const rel = path.relative(webDir, file).split(path.sep).join('/');
        if (rel.startsWith('assets/')) res.set('Cache-Control', 'public, max-age=31536000, immutable');
        else res.set('Cache-Control', 'no-cache');
        if (rel === 'sw.js') res.set('Service-Worker-Allowed', '/');
        if (rel.endsWith('.webmanifest')) res.type('application/manifest+json');
      },
    }),
  );
  app.use((req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || path.extname(req.path)) return next();
    webHeaders(res);
    res.set('Cache-Control', 'no-cache');
    res.sendFile(index);
  });
}

export function createApp({ dataDir = process.env.DATA_DIR || './data', corsOrigins = process.env.CORS_ORIGIN || '*', webDir = null, store, relayFetch, relayResolve, relay = process.env.RELAY_ENABLED !== 'false', omnistack = {}, web = {}, keys = {}, tokens } = {}) {
  const app = express();
  const ws = store || new WorkspaceStore(dataDir);
  const started = Date.now();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    });
    next();
  });
  const origins = parseOrigins(corsOrigins);
  app.use('/api', rateLimit({ windowMs: 60_000, max: Number(process.env.RATE_LIMIT || 240) }));
  // MCP + Kaggle pass-through relays (own CORS + raw bodies), before the JSON API middleware
  // sealed Omni tokens (omt1.…): the caller's Kaggle key + Omnistack connection, sealed by this server
  const sealer = tokens || new TokenSealer({ dataDir });
  if (!sealer.persistent && process.env.NODE_ENV === 'production') console.warn('OMNI_TOKEN_SECRET is not set: Omni tokens stop working when this server restarts');
  const kaggleAuthFor = (req) => {
    const t = /^bearer\s+(\S+)$/i.exec(req.get('authorization') || '')?.[1];
    if (!isSealedToken(t)) return null;
    const o = sealer.open(t);
    return o?.sec?.kaggle && o.scopes.includes('kaggle') ? kaggleAuth(o.sec.kaggle) : false;
  };
  const relays = relayRouters({ origins, enabled: relay, kaggleAuthFor, ...(relayFetch ? { fetchImpl: relayFetch } : {}), ...(relayResolve ? { resolve: relayResolve } : {}) });
  app.use('/api/ai/relay', relays.ai);
  app.use('/api/mcp/relay', relays.mcp);
  app.use('/api/kaggle/relay', relays.kaggle);
  // multimodal endpoint: own CORS (key headers) and body parsing (multipart uploads)
  app.use('/api/omnistack', omnistackRouter({ origins, tokens: sealer, ...(relayFetch ? { kaggleFetch: relayFetch } : {}), ...omnistack }));
  // key setup: Kaggle key -> Omnistack URL + key -> one sealed Omni token
  app.use(
    '/api/keys',
    keysRouter({
      origins,
      tokens: sealer,
      ...(relayFetch ? { kaggleFetch: relayFetch } : {}),
      ...(omnistack.fetchImpl ? { omnistackFetch: omnistack.fetchImpl } : {}),
      ...(omnistack.resolve || relayResolve ? { resolve: omnistack.resolve || relayResolve } : {}),
      ...(omnistack.env ? { env: omnistack.env } : {}),
      ...keys,
    }),
  );
  // the web for agents: search, read, discover MCP / UTCP endpoints (SSRF-guarded, never connects)
  app.use('/api', webRouter({ origins, ...(relayFetch ? { fetchImpl: relayFetch } : {}), ...(relayResolve ? { resolve: relayResolve } : {}), ...web }));
  app.use(cors({ origin: origins, methods: ['GET', 'POST', 'PUT', 'DELETE'], allowedHeaders: ['Content-Type', 'x-omni-token', 'If-Match'], maxAge: 600 }));
  app.use(express.json({ limit: '12mb' }));
  app.use(express.text({ type: ['text/csv', 'text/plain'], limit: '12mb' }));

  const about = (req, res) => res.json({ name: 'omniworkspace-api', version: VERSION, docs: '/api/health', web: Boolean(webDir) });
  app.get('/api', about);
  if (!webDir) app.get('/', about);
  app.get('/api/health', (req, res) => res.json({ ok: true, version: VERSION, uptimeSec: Math.round((Date.now() - started) / 1000) }));
  app.get('/api/guarantees', (req, res) => res.json({ guarantees: GUARANTEES, whereNormalWins: WHERE_NORMAL_WINS }));

  app.post('/api/omni/encode', (req, res) => {
    const m = toMulti(req.body || {});
    const payload = multiToPayload(m);
    const rawBytes = Array.isArray(req.body.values) ? JSON.stringify(req.body.values).length : null;
    const ruleBytes = JSON.stringify(payload).length;
    res.json({ payload, stats: { n: m.length, segments: m.numSegments, exceptions: m.numExceptions, families: m.familyCounts(), rawBytes, ruleBytes, ratio: rawBytes ? rawBytes / ruleBytes : null } });
  });

  app.post('/api/omni/decode', (req, res) => {
    if (!req.body?.payload) throw bad('send payload');
    const m = payloadToMulti(req.body.payload);
    if (m.length > MAX_VALUES) throw new HttpError(413, 'too many values to write out; use /api/omni/query with op window');
    res.json({ values: m.toNumbers() });
  });

  app.post('/api/omni/query', (req, res) => {
    const body = req.body || {};
    const m = toMulti(body);
    const ops = Array.isArray(body.ops) ? body.ops : [{ op: body.op, args: body.args }];
    if (ops.length > 50) throw bad('at most 50 ops per request');
    const results = ops.map(({ op, args }) => ({ op, ...runQuery(m, op, args) }));
    res.json(Array.isArray(body.ops) ? { results } : results[0]);
  });

  app.post('/api/table/encode', (req, res) => {
    const csv = typeof req.body === 'string' ? req.body : req.body?.csv;
    if (typeof csv !== 'string' || !csv.trim()) throw bad('send CSV text (text/csv body or {csv})');
    const { table, stats } = encodeTable(csv);
    res.json({ table, stats });
  });

  app.post('/api/table/decode', (req, res) => {
    if (!req.body?.table) throw bad('send table');
    res.type('text/csv').send(decodeTable(req.body.table));
  });

  app.post('/api/table/analyze', (req, res) => {
    const body = req.body || {};
    const table = body.table || (typeof body.csv === 'string' ? encodeTable(body.csv).table : null);
    if (!table) throw bad('send table or csv');
    const cols = tableColumns(table);
    const meta = Object.fromEntries(table.cols.map((c) => [c.name, c]));
    const columns = {};
    for (const [name, m] of Object.entries(cols)) {
      if (meta[name].type === 'number') columns[name] = { type: 'number', ...describe(m), trend: trend(m) };
      else if (meta[name].type === 'category') {
        columns[name] = { type: 'category', distinct: meta[name].dict.length, segments: m.numSegments };
      } else columns[name] = { type: meta[name].type, min: m.min(), max: m.max(), segments: m.numSegments };
    }
    const numeric = Object.keys(columns).filter((k) => columns[k].type === 'number');
    const correlations = [];
    for (let a = 0; a < numeric.length; a++) {
      for (let b = a + 1; b < numeric.length; b++) correlations.push({ a: numeric[a], b: numeric[b], r: correlation(cols[numeric[a]], cols[numeric[b]]) });
    }
    let groups = null;
    if (body.groupBy && body.value && meta[body.groupBy]?.type === 'category' && cols[body.value]) {
      groups = groupBy(cols[body.groupBy], cols[body.value], meta[body.groupBy].dict);
    }
    res.json({ rows: table.rows, columns, correlations, groups });
  });

  app.post('/api/virtual', (req, res) => {
    const { spec, from = 0, count = 50 } = req.body || {};
    if (!spec) throw bad('send spec, e.g. "AP 5 3 1e12"');
    const m = virtualColumn(spec);
    const c = Math.min(MAX_WINDOW, int(count, 'count'));
    const f = int(from, 'from');
    res.json({
      n: m.length,
      from: f,
      values: m.window(f, f + c),
      total: String(m.totalExact()),
      mean: m.mean(),
      median: m.median(),
      min: m.min(),
      max: m.max(),
      segments: m.describeSegments(),
    });
  });

  app.post('/api/command', (req, res) => {
    const { text, columns } = req.body || {};
    if (typeof text !== 'string') throw bad('send text');
    res.json(parseCommand(text.slice(0, 500), { columns: Array.isArray(columns) ? columns.slice(0, 500).map(String) : [] }));
  });

  // ---- workspaces
  const token = (req) => req.get('x-omni-token');
  const checkSize = (doc) => {
    if (JSON.stringify(doc).length > 4_000_000) throw new HttpError(413, 'workspace larger than 4 MB of rules');
  };

  app.post('/api/workspaces', async (req, res) => {
    const doc = rulesOnly(req.body?.doc ?? {});
    checkSize(doc);
    const created = await ws.create(doc);
    res.status(201).json(created);
  });

  app.get('/api/workspaces/:id', async (req, res) => {
    if (!WorkspaceStore.validId(req.params.id)) throw bad('bad id');
    const rec = await ws.get(req.params.id);
    if (!rec) throw new HttpError(404, 'workspace not found');
    res.json(rec);
  });

  app.put('/api/workspaces/:id', async (req, res) => {
    if (!WorkspaceStore.validId(req.params.id)) throw bad('bad id');
    const doc = rulesOnly(req.body?.doc);
    checkSize(doc);
    const ifMatch = req.get('If-Match');
    const r = await ws.update(req.params.id, token(req), doc, ifMatch ? Number(ifMatch) : undefined);
    if (r.status === 404) throw new HttpError(404, 'workspace not found');
    if (r.status === 403) throw new HttpError(403, 'wrong or missing x-omni-token');
    if (r.status === 409) return res.status(409).json({ error: 'version conflict', version: r.version });
    res.json(r);
  });

  app.delete('/api/workspaces/:id', async (req, res) => {
    if (!WorkspaceStore.validId(req.params.id)) throw bad('bad id');
    const s = await ws.remove(req.params.id, token(req));
    if (s === 404) throw new HttpError(404, 'workspace not found');
    if (s === 403) throw new HttpError(403, 'wrong or missing x-omni-token');
    res.status(204).end();
  });

  app.use('/api', (req, res) => res.status(404).json({ error: `no route ${req.method} ${req.path}` }));

  if (webDir) serveWeb(app, webDir);

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    let status = err.status || err.statusCode || 500;
    if (err instanceof RangeError || err instanceof SyntaxError || err instanceof TypeError) status = err.status || 400;
    if (err.type === 'entity.too.large') status = 413;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'internal error' : err.message });
  });

  return app;
}
