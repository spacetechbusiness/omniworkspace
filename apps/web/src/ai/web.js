/**
 * The web for the app's agents, through the Omni API (apps/api/src/web.js): search, read a page,
 * and discover MCP / UTCP endpoints. The browser never fetches other sites itself here, so there
 * are no CORS problems and the API's SSRF guard applies to every address.
 */
import { apiBase } from '../lib/api.js';

export class WebError extends Error {}

async function get(settings, path, { fetchImpl = (...a) => fetch(...a), signal } = {}) {
  const base = apiBase(settings);
  if (!base) throw new WebError('Web search needs the Omni API (the server edition, or the API URL in settings).');
  let r;
  try {
    r = await fetchImpl(`${base}${path}`, { signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new WebError(`The Omni API is unreachable (${e.message}).`);
  }
  const text = await r.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text.slice(0, 200) };
  }
  if (!r.ok) throw new WebError(data.error || `HTTP ${r.status}`);
  return data;
}

export const webReady = (settings) => Boolean(apiBase(settings));

/** {query, engine, results: [{title, url, snippet}]} */
export const webSearch = (q, { settings, n = 8, ...o } = {}) => get(settings, `/api/web/search?q=${encodeURIComponent(q)}&n=${n}`, o);

/** {url, title, type, text, chars} */
export const webRead = (url, { settings, ...o } = {}) => get(settings, `/api/web/read?url=${encodeURIComponent(url)}`, o);

/** {candidates: [{kind: 'mcp'|'utcp', url, name, description, version, tools?, auth, source}]} */
export function discover({ url, q }, { settings, ...o } = {}) {
  if (url) return get(settings, `/api/discover?url=${encodeURIComponent(url)}`, o);
  return get(settings, `/api/discover?q=${encodeURIComponent(q || '')}`, o);
}

/** "github", "https://example.com" or "find a weather mcp" -> {url} or {q}. */
export function discoverQuery(text) {
  const t = String(text || '').trim();
  const link = /\bhttps?:\/\/[^\s"'<>]+/i.exec(t)?.[0] || (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(t) ? `https://${t}` : null);
  if (link) return { url: link.replace(/[.,)]+$/, '') };
  return { q: t.replace(/^(?:find|search|look for|discover)\s+(?:an?\s+|some\s+)?/i, '').replace(/\s+(?:mcp|utcp)(?:\s+servers?|\s+apis?|\s+endpoints?)?$/i, '').trim() || t };
}

/** A candidate's stable key (for "Don't connect", remembered per address). */
export const candidateKey = (c) => `${c.kind}:${String(c.url).replace(/\/+$/, '').toLowerCase()}`;

let cid = 0;
/** A discovery candidate -> a saved connector (state.mcpServers entry). */
export function connectorFrom(c, { once = false } = {}) {
  return { id: `${c.kind}${Date.now().toString(36)}${(cid++).toString(36)}`, name: String(c.name || new URL(c.url).hostname).replace(/[^\w-]+/g, '_').slice(0, 24), url: c.url, enabled: true, protocol: c.kind === 'utcp' ? 'utcp' : 'mcp', ...(once ? { once: true } : {}) };
}
