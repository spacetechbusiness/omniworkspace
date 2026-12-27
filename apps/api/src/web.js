/**
 * The web, for the app's agents: search, read a page, and discover tool endpoints (MCP and UTCP).
 * Everything runs here, not in the browser (no CORS problems), and every address is checked
 * first: public https only, no private networks (checkPublicUrl), redirects re-checked hop by hop.
 *
 *   GET /api/web/search?q=…&n=8        [{title, url, snippet}] (Brave or SearXNG when configured,
 *                                      else DuckDuckGo, else Wikipedia); cached for 10 minutes
 *   GET /api/web/read?url=…            {url, title, text} (HTML to plain text, 2 MB at most)
 *   GET /api/discover?url=…            MCP / UTCP endpoints found at or linked from that address
 *   GET /api/discover?q=…              MCP servers in the public MCP registry that match the words
 *
 * Discovery never connects anything: it returns candidates. The app shows them to the person,
 * who chooses Connect, Connect once, or Don't connect.
 *
 * Env: WEB_ENABLED=false turns it off · BRAVE_API_KEY · SEARXNG_URL · WEB_RATE_LIMIT (per minute)
 */
import express from 'express';
import cors from 'cors';
import { checkPublicUrl } from './relay.js';
import { rateLimit } from './ratelimit.js';

const UA = 'Mozilla/5.0 (compatible; OmniWorkspace/1.0; +https://github.com/spacetechbusiness/omniworkspace)';
export const MCP_REGISTRY = 'https://registry.modelcontextprotocol.io/v0/servers';
const MAX_BYTES = 2 * 1024 * 1024;
const MCP_PROTOCOL = '2025-06-18';

class WebError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** A small time-limited cache (LRU by insertion). */
export class TtlCache {
  constructor(max = 200, ttlMs = 10 * 60_000) {
    Object.assign(this, { max, ttlMs, map: new Map() });
  }
  get(k, now = Date.now()) {
    const e = this.map.get(k);
    if (!e) return undefined;
    if (now > e.until) {
      this.map.delete(k);
      return undefined;
    }
    return e.v;
  }
  set(k, v, now = Date.now()) {
    this.map.delete(k);
    this.map.set(k, { v, until: now + this.ttlMs });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }
}

/**
 * fetch with the SSRF guard on every hop, a timeout and a size cap.
 * Returns {status, url, type, headers, text}.
 */
export async function safeFetch(raw, { fetchImpl, resolve, method = 'GET', headers = {}, body, timeoutMs = 15_000, maxBytes = MAX_BYTES, hops = 3 } = {}) {
  let url = (await checkPublicUrl(raw, { resolve })).href;
  for (let hop = 0; ; hop++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    let r;
    try {
      r = await fetchImpl(url, { method, headers: { 'user-agent': UA, ...headers }, body, redirect: 'manual', signal: ctrl.signal });
    } catch (e) {
      clearTimeout(t);
      throw new WebError(e.name === 'AbortError' ? 504 : 502, `${new URL(url).hostname}: ${e.name === 'AbortError' ? 'timed out' : 'unreachable'}`);
    }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      clearTimeout(t);
      if (hop >= hops) throw new WebError(502, 'too many redirects');
      url = (await checkPublicUrl(new URL(r.headers.get('location'), url).href, { resolve })).href;
      continue;
    }
    try {
      const text = await readCapped(r, maxBytes);
      return { status: r.status, url, type: r.headers.get('content-type') || '', headers: r.headers, text };
    } finally {
      clearTimeout(t);
    }
  }
}

async function readCapped(r, maxBytes) {
  if (!r.body?.getReader) {
    const t = await r.text();
    return t.slice(0, maxBytes);
  }
  const reader = r.body.getReader();
  const chunks = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    chunks.push(value);
    if (n >= maxBytes) {
      reader.cancel().catch(() => {});
      break;
    }
  }
  return new TextDecoder().decode(Buffer.concat(chunks.map((c) => Buffer.from(c))).subarray(0, maxBytes));
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#x27': "'", '#x2F': '/' };
export const decode = (s) =>
  String(s)
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+|#39);/gi, (m, e) => (ENT[e] ?? (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : m)));

/** HTML -> {title, text}: scripts, styles and tags out, blocks to line breaks, spaces collapsed. */
export function htmlToText(html) {
  const title = decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '').trim()).replace(/\s+/g, ' ');
  const text = decode(
    String(html)
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|template|iframe|title)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/?(?:b|i|em|strong|span|a|code|small|sup|sub|mark|abbr)\b[^>]*>/gi, '')
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|\/header|\/footer)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\f\v ]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { title, text };
}

/** DuckDuckGo's HTML results page -> [{title, url, snippet}]. */
export function parseDuckDuckGo(html) {
  const out = [];
  const anchors = [...String(html).matchAll(/<a\b[^>]*class="[^"]*\bresult__a\b[^"]*"[^>]*>([\s\S]*?)<\/a>/g)];
  anchors.forEach((m, i) => {
    if (out.length >= 20) return;
    let href = decode(/href="([^"]+)"/.exec(m[0])?.[1] || '');
    const uddg = /[?&]uddg=([^&]+)/.exec(href);
    if (uddg) href = decodeURIComponent(uddg[1]);
    if (href.startsWith('//')) href = `https:${href}`;
    if (!/^https?:\/\//.test(href) || /duckduckgo\.com\/y\.js/.test(href)) return;
    // the snippet belongs to this result: between this title and the next
    const seg = html.slice(m.index + m[0].length, anchors[i + 1]?.index ?? html.length);
    const sn = /class="[^"]*\bresult__snippet\b[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/.exec(seg)?.[1] || '';
    out.push({ title: decode(m[1].replace(/<[^>]+>/g, '')).trim(), url: href, snippet: decode(sn.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim() });
  });
  return out;
}

/** The search engines, in order; the first that gives results wins. */
export function searchEngines(env) {
  const list = [];
  if (env.BRAVE_API_KEY) list.push('brave');
  if (env.SEARXNG_URL) list.push('searxng');
  list.push('duckduckgo', 'wikipedia');
  return list;
}

async function searchWith(engine, q, n, { fetchImpl, resolve, env }) {
  const get = (url, headers) => safeFetch(url, { fetchImpl, resolve, headers, timeoutMs: 10_000 });
  if (engine === 'brave') {
    const r = await get(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${n}`, { accept: 'application/json', 'x-subscription-token': env.BRAVE_API_KEY });
    return (JSON.parse(r.text).web?.results || []).map((x) => ({ title: x.title, url: x.url, snippet: decode(String(x.description || '').replace(/<[^>]+>/g, '')) }));
  }
  if (engine === 'searxng') {
    const r = await get(`${String(env.SEARXNG_URL).replace(/\/+$/, '')}/search?q=${encodeURIComponent(q)}&format=json`, { accept: 'application/json' });
    return (JSON.parse(r.text).results || []).map((x) => ({ title: x.title, url: x.url, snippet: x.content || '' }));
  }
  if (engine === 'duckduckgo') {
    const r = await get(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, { accept: 'text/html' });
    return r.status === 200 ? parseDuckDuckGo(r.text) : [];
  }
  const r = await get(`https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=${n}&srsearch=${encodeURIComponent(q)}`, { accept: 'application/json' });
  return (JSON.parse(r.text).query?.search || []).map((x) => ({ title: x.title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(x.title.replace(/ /g, '_'))}`, snippet: decode(String(x.snippet || '').replace(/<[^>]+>/g, '')) }));
}

export async function webSearch(q, { n = 8, fetchImpl, resolve, env = process.env, cache } = {}) {
  const key = `${q}\n${n}`;
  const hit = cache?.get(key);
  if (hit) return { ...hit, cached: true };
  const tried = [];
  for (const engine of searchEngines(env)) {
    try {
      const results = (await searchWith(engine, q, n, { fetchImpl, resolve, env })).filter((x) => x.url && x.title).slice(0, n);
      tried.push(engine);
      if (results.length) {
        const out = { query: q, engine, results };
        cache?.set(key, out);
        return out;
      }
    } catch {
      tried.push(`${engine} (failed)`);
    }
  }
  return { query: q, engine: null, results: [], tried };
}

// ---------------------------------------------------------------- discovery (MCP, UTCP)

/** Is this JSON a UTCP manual? (utcp_version, or tools that carry a call template / provider) */
export function isUtcpManual(j) {
  return !!j && typeof j === 'object' && (typeof j.utcp_version === 'string' || (Array.isArray(j.tools) && j.tools.some((t) => t && (t.tool_call_template || t.tool_provider))));
}

/** Every http(s) URL inside a JSON document under keys that name an endpoint. */
export function endpointUrls(j, depth = 0, out = new Set()) {
  if (!j || typeof j !== 'object' || depth > 6) return out;
  for (const [k, v] of Object.entries(j)) {
    if (typeof v === 'string' && /^https?:\/\//.test(v) && /url|endpoint|href|streamable|http|server/i.test(k)) out.add(v);
    else if (v && typeof v === 'object') endpointUrls(v, depth + 1, out);
  }
  return out;
}

function parseRpc(text, type) {
  if (/event-stream/.test(type)) {
    for (const ev of text.split(/\r?\n\r?\n/)) {
      const data = ev.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
      try {
        const m = JSON.parse(data);
        if (m.result || m.error) return m;
      } catch {}
    }
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** One MCP handshake (initialize): who the server is, or that it wants a token. */
export async function probeMcp(url, opts) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: MCP_PROTOCOL, capabilities: {}, clientInfo: { name: 'omni-workspace-discovery', version: '1.0.0' } } });
  const r = await safeFetch(url, { ...opts, method: 'POST', body, headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, timeoutMs: 8000, maxBytes: 256 * 1024 });
  if (r.status === 401 || r.status === 403) {
    const how = r.headers.get('www-authenticate') || '';
    return { kind: 'mcp', url: r.url, name: new URL(r.url).hostname, auth: /resource_metadata|oauth/i.test(how) ? 'oauth' : 'bearer', note: 'needs sign-in or a token' };
  }
  if (r.status >= 400) return null;
  const m = parseRpc(r.text, r.type);
  if (!m?.result?.protocolVersion) return null;
  return { kind: 'mcp', url: r.url, name: m.result.serverInfo?.name || new URL(r.url).hostname, version: m.result.protocolVersion, description: m.result.instructions ? String(m.result.instructions).slice(0, 200) : '', auth: 'none' };
}

/** A UTCP manual at this URL: its tools (names), or null. */
export async function probeUtcp(url, opts) {
  const r = await safeFetch(url, { ...opts, headers: { accept: 'application/json' }, timeoutMs: 8000, maxBytes: 512 * 1024 });
  if (r.status >= 400) return null;
  let j;
  try {
    j = JSON.parse(r.text);
  } catch {
    return null;
  }
  if (!isUtcpManual(j)) return null;
  const tools = (j.tools || []).filter((t) => t?.name);
  return { kind: 'utcp', url: r.url, name: j.name || j.info?.title || new URL(r.url).hostname, version: j.utcp_version || '', description: String(j.description || j.info?.description || '').slice(0, 200), tools: tools.slice(0, 40).map((t) => t.name), toolCount: tools.length, auth: tools.some((t) => (t.tool_call_template || t.tool_provider)?.auth) ? 'key' : 'none' };
}

/** Candidates at or linked from one address. Probes run in parallel; failures are skipped. */
export async function discoverAt(raw, opts) {
  const u = await checkPublicUrl(raw, { resolve: opts.resolve });
  const origin = u.origin;
  const tries = [];
  const mcpUrls = new Set([u.href, `${origin}/mcp`]);
  const utcpUrls = new Set([`${origin}/utcp`, `${origin}/.well-known/utcp`, `${origin}/.well-known/utcp.json`]);
  if (/\.json$|utcp/i.test(u.pathname)) utcpUrls.add(u.href);
  // server cards and manifests that point at the real endpoint
  const cards = [`${origin}/.well-known/mcp.json`, `${origin}/.well-known/mcp`, `${origin}/.well-known/mcp/server.json`];
  const page = await safeFetch(u.href, { ...opts, headers: { accept: 'text/html, application/json' }, timeoutMs: 8000, maxBytes: 512 * 1024 }).catch(() => null);
  if (page && page.status < 400) {
    if (/json/.test(page.type)) {
      try {
        const j = JSON.parse(page.text);
        if (isUtcpManual(j)) utcpUrls.add(page.url);
        for (const x of endpointUrls(j)) mcpUrls.add(x);
      } catch {}
    } else if (/html/.test(page.type)) {
      // <link rel="mcp" href> and links that look like MCP or UTCP endpoints (a few)
      const hrefs = [...page.text.matchAll(/<(?:a|link)\b[^>]*href="([^"#]+)"[^>]*>/gi)].map((m) => decode(m[1]));
      for (const h of hrefs.slice(0, 400)) {
        let abs;
        try {
          abs = new URL(h, page.url).href;
        } catch {
          continue;
        }
        if (!/^https:/.test(abs)) continue;
        if (/\/mcp(?:\/|$|\?)|\/sse(?:\/|$)/i.test(abs) && mcpUrls.size < 8) mcpUrls.add(abs);
        if (/utcp/i.test(abs) && utcpUrls.size < 8) utcpUrls.add(abs);
      }
    }
  }
  for (const c of cards) tries.push(safeFetch(c, { ...opts, headers: { accept: 'application/json' }, timeoutMs: 8000, maxBytes: 128 * 1024 }).then((r) => {
    if (r.status >= 400) return null;
    const j = JSON.parse(r.text);
    for (const x of endpointUrls(j)) mcpUrls.add(x);
    return null;
  }));
  await Promise.allSettled(tries);
  const found = await Promise.allSettled([...[...mcpUrls].map((x) => probeMcp(x, opts)), ...[...utcpUrls].map((x) => probeUtcp(x, opts))]);
  return dedupe(found.filter((f) => f.status === 'fulfilled' && f.value).map((f) => ({ ...f.value, source: raw })));
}

/** The public MCP registry: servers with a remote (Streamable HTTP) endpoint that match the words. */
export async function discoverRegistry(q, opts) {
  const r = await safeFetch(`${MCP_REGISTRY}?search=${encodeURIComponent(q)}&limit=30`, { ...opts, headers: { accept: 'application/json' }, timeoutMs: 10_000 });
  if (r.status >= 400) throw new WebError(502, `the MCP registry answered HTTP ${r.status}`);
  const j = JSON.parse(r.text);
  const out = [];
  for (const e of j.servers || []) {
    const s = e.server || e;
    for (const rem of s.remotes || []) {
      if (!/^https:\/\//.test(rem.url || '') || /\{/.test(rem.url)) continue; // templated URLs need values first
      out.push({ kind: 'mcp', url: rem.url, name: s.title || s.name, description: String(s.description || '').slice(0, 200), version: s.version || '', transport: rem.type || 'streamable-http', supported: rem.type !== 'sse', auth: (rem.headers || []).some((h) => /authorization/i.test(h.name || '')) ? 'bearer' : 'unknown', source: 'MCP registry', repository: s.repository?.url || '' });
    }
  }
  return dedupe(out).slice(0, 20);
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((c) => {
    const k = `${c.kind} ${c.url.replace(/\/+$/, '')}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ---------------------------------------------------------------- routes

export function webRouter({ origins = '*', fetchImpl = (...a) => fetch(...a), resolve, env = process.env, enabled = env.WEB_ENABLED !== 'false', rate = Number(env.WEB_RATE_LIMIT || 40) } = {}) {
  const r = express.Router();
  // mounted at /api: these checks belong to the three routes below only, not to the rest of the API
  const guard = [cors({ origin: origins, methods: ['GET'], maxAge: 600 }), (req, res, next) => (enabled ? next() : res.status(404).json({ error: 'web search is turned off on this server' })), rateLimit({ windowMs: 60_000, max: rate })];
  const cache = new TtlCache();
  const pages = new TtlCache(100, 5 * 60_000);
  const opts = { fetchImpl, resolve };
  const fail = (res, e) => res.status(e.status || 500).json({ error: e.status ? e.message : 'internal error' });

  r.get('/web/search', ...guard, async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 300);
    if (!q) return res.status(400).json({ error: 'send q=<words>' });
    const n = Math.max(1, Math.min(20, Number(req.query.n) || 8));
    try {
      res.json(await webSearch(q, { n, ...opts, env, cache }));
    } catch (e) {
      fail(res, e);
    }
  });

  r.get('/web/read', ...guard, async (req, res) => {
    const url = String(req.query.url || '');
    try {
      const hit = pages.get(url);
      if (hit) return res.json({ ...hit, cached: true });
      const p = await safeFetch(url, { ...opts, headers: { accept: 'text/html, text/plain, application/json' } });
      if (p.status >= 400) throw new WebError(502, `${new URL(p.url).hostname} answered HTTP ${p.status}`);
      const { title, text } = /html/.test(p.type) ? htmlToText(p.text) : { title: '', text: p.text };
      const out = { url: p.url, title, type: p.type.split(';')[0], text: text.slice(0, 60_000), chars: text.length };
      pages.set(url, out);
      res.json(out);
    } catch (e) {
      fail(res, e);
    }
  });

  r.get('/discover', ...guard, async (req, res) => {
    const url = String(req.query.url || '').trim();
    const q = String(req.query.q || '').trim().slice(0, 120);
    try {
      if (url) return res.json({ url, candidates: await discoverAt(url, opts) });
      if (q) return res.json({ q, candidates: await discoverRegistry(q, opts) });
      res.status(400).json({ error: 'send url=<a link> or q=<words>' });
    } catch (e) {
      fail(res, e);
    }
  });
  return r;
}
