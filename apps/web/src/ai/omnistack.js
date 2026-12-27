/**
 * The browser's way to the owner's Omnistack model (on Kaggle). The browser never calls Kaggle or
 * the tunnel itself (the FastAPI server sends no CORS headers); it calls this app's own API, which
 * forwards to Omnistack (apps/api/src/omnistack):
 *
 *   browser ──► Omni API /api/omnistack ──► Omnistack REST API (tunnel URL) ──► Kaggle GPU
 *
 * Connection: the Omnistack URL and omni_… key saved in AI Studio → Keys (this browser only, sent
 * as x-omnistack-url / x-omnistack-key), or none, when the API server has OMNISTACK_URL/KEY.
 *
 *   ask({ text, outputs, files, tier })  -> { text, image, audio, video, raw }   (media as blob: URLs)
 *   connection(settings)                 -> { base, url, key }
 *   status(settings)                     -> GET /api/omnistack (connected or not)
 */
import { getKey } from './keys.js';
import { apiBase } from '../lib/api.js';

export const OUTPUT_KINDS = ['text', 'image', 'audio', 'video'];
export const TIERS = ['auto', 'light', 'medium', 'high', 'best'];
/** Credits the upstream charges per output (times the tier's multiplier). */
export const CREDITS = { text: 1, audio: 2, image: 5, video: 20 };

export class OmnistackError extends Error {
  constructor(message, { status = 0, code = '' } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Omnistack can be asked: there is an Omni API to go through (its key may live on that server). */
export function omnistackReady(settings) {
  return Boolean(apiBase(settings));
}

export function connection(settings) {
  return { base: apiBase(settings), url: getKey('omnistackUrl'), key: getKey('omnistack'), token: getKey('omniToken') };
}

function headers(c, json = true) {
  const h = {};
  if (json) h['content-type'] = 'application/json';
  // the sealed Omni token (Key setup) carries the Kaggle key + Omnistack connection; a URL or key
  // typed here as well wins over the one inside it
  if (c.token) h.authorization = `Bearer ${c.token}`;
  if (c.url) h['x-omnistack-url'] = c.url;
  if (c.key) h['x-omnistack-key'] = c.key;
  return h;
}

const need = (c) => {
  if (!c.base) throw new OmnistackError('Omnistack needs the Omni API: use the server edition, or set the API URL in settings to your own `npm start` (it forwards to your Kaggle Omnistack).', { code: 'no_api' });
};

async function readJson(r) {
  const text = await r.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { error: text.slice(0, 200) || `HTTP ${r.status}` };
  }
}

/** base64 media -> a blob: URL the page can play or show (and revoke later). */
export function mediaUrl(m) {
  if (!m?.data) return m?.url ? null : null;
  const bin = atob(m.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: m.mime_type || 'application/octet-stream' }));
}

/** The upstream answer -> what the app shows. */
export function shape(raw) {
  const o = raw?.output || {};
  const media = (k) => (o[k] && typeof o[k] === 'object' ? { ...o[k], data: undefined, src: mediaUrl(o[k]) } : null);
  return {
    text: typeof o.text === 'string' ? o.text : '',
    image: media('image'),
    audio: media('audio'),
    video: media('video'),
    errors: raw?.errors || [],
    tier: raw?.tier || '',
    credits: raw?.usage?.credits ?? null,
    seconds: raw?.seconds?.total ?? null,
    raw,
  };
}

/**
 * One request. Waits through the Kaggle GPU queue (the API polls for about 85 s; past that it hands
 * back a job id, which this polls). files: [File|Blob|{name, data: base64}].
 */
export async function ask({ text = '', outputs = ['text'], files = [], tier = 'auto', settings, signal, fetchImpl = (...a) => fetch(...a), pollMs = 4000, maxWaitMs = 10 * 60_000, extra = {} } = {}) {
  const c = connection(settings);
  need(c);
  const enc = [];
  for (const f of files) {
    if (f && typeof f.data === 'string') enc.push({ name: f.name || 'file', data: f.data });
    else if (f) enc.push({ name: f.name || 'file', data: await blobToBase64(f) });
  }
  const body = JSON.stringify({ text, outputs, tier, files: enc, ...extra });
  let r;
  try {
    r = await fetchImpl(`${c.base}/api/omnistack`, { method: 'POST', headers: headers(c), body, signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new OmnistackError(`The Omni API is unreachable (${e.message}).`, { code: 'unreachable' });
  }
  let data = await readJson(r);
  const end = Date.now() + maxWaitMs;
  while (r.status === 202 && data.job_id && Date.now() < end) {
    await new Promise((ok, no) => {
      const t = setTimeout(ok, pollMs);
      signal?.addEventListener('abort', () => (clearTimeout(t), no(Object.assign(new Error('stopped'), { name: 'AbortError' }))), { once: true });
    });
    r = await fetchImpl(`${c.base}/api/omnistack/jobs/${data.job_id}`, { headers: headers(c, false), signal });
    data = await readJson(r);
  }
  if (!r.ok) throw new OmnistackError(data.error || `Omnistack answered HTTP ${r.status}`, { status: r.status, code: data.code || '' });
  if (r.status === 202) throw new OmnistackError('Omnistack is still working after 10 minutes; try a lighter tier or fewer outputs.', { status: 202, code: 'slow' });
  if (data.status === 'failed') throw new OmnistackError(data.errors?.map((e) => e.message).join('; ') || 'Omnistack could not make this answer', { code: 'failed' });
  return shape(data);
}

/** What the API says about Omnistack: {connected: {url, key, from}, outputs, tiers, limits}. */
export async function status(settings, { fetchImpl = (...a) => fetch(...a) } = {}) {
  const c = connection(settings);
  need(c);
  const r = await fetchImpl(`${c.base}/api/omnistack`, { headers: headers(c, false) });
  return readJson(r);
}

/** The Kaggle server's health ({status, tiers, loaded}), through the API. */
export async function health(settings, { fetchImpl = (...a) => fetch(...a) } = {}) {
  const c = connection(settings);
  need(c);
  const r = await fetchImpl(`${c.base}/api/omnistack/health`, { headers: headers(c, false) });
  const d = await readJson(r);
  if (!r.ok) throw new OmnistackError(d.error || `HTTP ${r.status}`, { status: r.status, code: d.code || '' });
  return d;
}

export async function blobToBase64(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}
