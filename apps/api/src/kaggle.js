/**
 * Server-side Kaggle calls for key setup: check a Kaggle key, and find the Omnistack tunnel URL from
 * the notebook that serves it (omnistack-2-rest-api), so a caller can reach the model with just
 * their Kaggle key and an omni_… key.
 *
 * Kaggle's API (the one the kaggle CLI uses): POST https://api.kaggle.com/v1/<service>/<Method>
 * with a JSON body; auth is a Kaggle API token (Bearer) or a legacy kaggle.json username + key
 * (Basic). Nothing here is stored or logged.
 *
 * Where the URL comes from: the notebook's latest output, i.e. its log and small text/JSON output
 * files (url.txt, omnistack_url.json, …). Kaggle publishes a version's output when the version
 * finishes; while a session is still running, its live log is not available through the API, so
 * the URL found may be from the last finished version (it is checked with /health before use).
 */
export const KAGGLE_API = 'https://api.kaggle.com/v1';
const KERNELS = 'kernels.KernelsApiService';
/** Output files are served from these hosts only (signed links). */
const OUTPUT_HOSTS = /(^|\.)(googleapis\.com|kaggle\.com|kaggleusercontent\.com|kaggle\.net)$/;
export const DEFAULT_NOTEBOOK_SLUG = 'omnistack-2-rest-api';

export class KaggleError extends Error {
  constructor(status, message, code = 'kaggle') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** The Authorization header for Kaggle, or null. */
export function kaggleAuth(k = {}) {
  if (k.token) return `Bearer ${k.token}`;
  if (k.username && k.key) return `Basic ${Buffer.from(`${k.username}:${k.key}`).toString('base64')}`;
  return null;
}

export async function kaggleCall(creds, method, body, { fetchImpl = (...a) => fetch(...a), timeoutMs = 20_000, service = KERNELS } = {}) {
  const auth = kaggleAuth(creds);
  if (!auth) throw new KaggleError(400, 'send kaggle: {username, token} (a Kaggle API token) or {username, key} (from kaggle.json)', 'no_kaggle_key');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  let r;
  try {
    r = await fetchImpl(`${KAGGLE_API}/${service}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: auth, 'user-agent': 'omni-workspace' }, body: JSON.stringify(body || {}), signal: ctrl.signal, redirect: 'error' });
  } catch (e) {
    throw new KaggleError(e.name === 'AbortError' ? 504 : 502, `Kaggle is unreachable (${e.name === 'AbortError' ? 'timeout' : e.message})`, 'kaggle_unreachable');
  } finally {
    clearTimeout(t);
  }
  const text = await r.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text.slice(0, 200) };
  }
  if (r.status === 401 || r.status === 403) throw new KaggleError(401, `Kaggle refused this key (${r.status}): ${data.message || 'check the token, or create a new one at kaggle.com → Settings → API'}`, 'kaggle_refused');
  if (r.status === 404) throw new KaggleError(404, `Kaggle: not found (${data.message || method})`, 'kaggle_not_found');
  if (!r.ok) throw new KaggleError(502, `Kaggle ${method} failed (${r.status}): ${data.message || ''}`.trim(), 'kaggle_error');
  return data;
}

/** Check the key: list the owner's notebooks. -> {username, notebooks: [{ref, title}], omnistack: [...]} */
export async function checkKaggle(creds, opts) {
  if (!creds?.username) throw new KaggleError(400, 'send your Kaggle username with the key', 'no_kaggle_user');
  const data = await kaggleCall(creds, 'ListKernels', { user: creds.username, pageSize: 100, sortBy: 'dateRun' }, opts);
  const list = (data.kernels || data.items || []).map((k) => ({ ref: k.ref || `${creds.username}/${k.slug || ''}`, title: k.title || k.ref || '' }));
  return { username: creds.username, notebooks: list.length, omnistack: list.filter((k) => /omnistack/i.test(`${k.ref} ${k.title}`)) };
}

const TUNNEL = /https:\/\/[a-z0-9][a-z0-9-]{0,62}\.(?:ngrok-free\.app|ngrok-free\.dev|ngrok\.app|ngrok\.dev|ngrok\.io|trycloudflare\.com|loca\.lt|pinggy\.link|a\.pinggy\.io|serveo\.net|lhr\.life)\b/gi;
const NAMED = /OMNISTACK_URL["'\s]*[:=]\s*["']?(https:\/\/[^\s"'\\<>]+)/gi;

/** The last tunnel URL in a text (an explicit OMNISTACK_URL=… wins), or null. */
export function findTunnelUrl(text) {
  const s = String(text || '').replace(/\\n/g, '\n').replace(/\\\//g, '/');
  const named = [...s.matchAll(NAMED)].map((m) => m[1]);
  if (named.length) return named.at(-1).replace(/[).,;]+$/, '').replace(/\/+$/, '');
  const any = s.match(TUNNEL);
  return any ? any.at(-1).replace(/\/+$/, '') : null;
}

/** "owner/slug" for the notebook; defaults to <username>/omnistack-2-rest-api. */
export function notebookRef(ref, username) {
  const r = String(ref || '').trim().replace(/^https?:\/\/www\.kaggle\.com\/code\//, '').replace(/\/+$/, '');
  if (/^[\w-]{1,60}\/[\w-]{1,100}$/.test(r)) return r;
  if (/^[\w-]{1,100}$/.test(r) && username) return `${username}/${r}`;
  if (username) return `${username}/${DEFAULT_NOTEBOOK_SLUG}`;
  throw new KaggleError(400, 'send notebook as "owner/slug" (e.g. you/omnistack-2-rest-api)', 'bad_notebook');
}

/**
 * Find the Omnistack URL from the notebook's latest output.
 * -> {notebook, status, url|null, foundIn: 'log'|'file:<name>'|null, files}
 */
export async function findOmnistackUrl(creds, ref, { fetchImpl = (...a) => fetch(...a) } = {}) {
  const notebook = notebookRef(ref, creds?.username);
  const [userName, kernelSlug] = notebook.split('/');
  let status = null;
  try {
    const s = await kaggleCall(creds, 'GetKernelSessionStatus', { userName, kernelSlug }, { fetchImpl });
    status = String(s.status || '').toLowerCase() || null;
  } catch (e) {
    if (e.code !== 'kaggle_not_found') throw e;
  }
  const out = await kaggleCall(creds, 'ListKernelSessionOutput', { userName, kernelSlug, pageSize: 100 }, { fetchImpl, timeoutMs: 30_000 });
  const files = (out.files || []).map((f) => ({ name: f.fileName || f.name || '', url: f.url || '' }));
  let url = findTunnelUrl(out.log);
  let foundIn = url ? 'log' : null;
  if (!url) {
    const wanted = files.filter((f) => /(url|tunnel|endpoint|omnistack|server).*\.(txt|json|log)$/i.test(f.name) && f.url).slice(0, 4);
    for (const f of wanted) {
      try {
        const u = new URL(f.url);
        if (u.protocol !== 'https:' || !OUTPUT_HOSTS.test(u.hostname)) continue;
        const r = await fetchImpl(u.href, { redirect: 'error' });
        if (!r.ok) continue;
        const text = (await r.text()).slice(0, 65_536);
        url = findTunnelUrl(text);
        if (url) {
          foundIn = `file:${f.name}`;
          break;
        }
      } catch {}
    }
  }
  return { notebook, status, url, foundIn, files: files.map((f) => f.name).slice(0, 50) };
}
