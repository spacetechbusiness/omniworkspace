/**
 * REST client for the Render API. Everything works offline (the multiomni library runs in the
 * browser); the API adds cloud save/share and server-side encoding.
 */
export function apiBase(settings) {
  const fromSettings = settings?.apiUrl?.trim();
  let env = import.meta.env.VITE_API_URL;
  // 'same-origin': the app is served by the API service itself (Render), so /api is on this host
  if (env === 'same-origin') env = typeof location !== 'undefined' ? location.origin : '';
  return (fromSettings || env || '').replace(/\/+$/, '');
}

/**
 * Wake the API early: a free Render service sleeps when idle and takes up to a minute to start,
 * so ping it once when the app opens instead of on the first save. Errors are ignored.
 */
export function warmApi(base) {
  if (!base || typeof fetch === 'undefined') return;
  fetch(`${base}/api/health`, { cache: 'no-store' }).catch(() => {});
}

async function call(base, path, { method = 'GET', body, token, ifMatch, timeout = 60000 } = {}) {
  if (!base) throw new Error('No API URL configured (set VITE_API_URL or the API field in settings)');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers['x-omni-token'] = token;
    if (ifMatch !== undefined) headers['If-Match'] = String(ifMatch);
    const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl.signal });
    const text = await r.text();
    const data = text ? (r.headers.get('content-type') || '').includes('json') ? JSON.parse(text) : text : null;
    if (!r.ok) {
      const err = new Error(data?.error || `HTTP ${r.status}`);
      err.status = r.status;
      err.data = data;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(t);
  }
}

export const api = {
  health: (base) => call(base, '/api/health', { timeout: 5000 }),
  createWorkspace: (base, doc) => call(base, '/api/workspaces', { method: 'POST', body: { doc } }),
  getWorkspace: (base, id) => call(base, `/api/workspaces/${encodeURIComponent(id)}`),
  updateWorkspace: (base, id, token, doc, version) => call(base, `/api/workspaces/${encodeURIComponent(id)}`, { method: 'PUT', body: { doc }, token, ifMatch: version }),
  analyze: (base, table) => call(base, '/api/table/analyze', { method: 'POST', body: { table } }),
  command: (base, text, columns) => call(base, '/api/command', { method: 'POST', body: { text, columns } }),
};
