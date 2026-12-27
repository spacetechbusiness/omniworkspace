/**
 * The REST API console (AI Studio → REST API): the Omnistack routes of the Omni API, ready to send,
 * and the same request as curl, PowerShell or JavaScript for testing from outside the app.
 *
 * Pure functions only (no React, no fetch), so they are unit tested:
 *   ENDPOINTS                       the routes, each with an example body
 *   buildRequest(ep, o)             -> {method, url, headers, body}
 *   redact(value)                   long base64 media -> "<base64 image/png, 12.3 kB>" for display
 *   mediaOf(json)                   [{kind, mime, data}] from an answer, for the preview
 *   toCurl / toPowerShell / toFetch the request as text, secrets replaced by environment variables
 *
 * Secrets: the saved Omnistack URL and key are sent as headers only when "use my saved connection" is
 * on, and the copied snippets never contain them ($OMNISTACK_URL, $OMNISTACK_KEY, $OMNI_VAULT, $OMNI_TOKEN,
 * $KAGGLE_API_TOKEN, $OMNISTACK_ADMIN_KEY instead).
 */

export const ENDPOINTS = [
  { id: 'info', method: 'GET', path: '/api/omnistack', label: 'What the API offers, and whether Omnistack is connected' },
  { id: 'health', method: 'GET', path: '/api/omnistack/health', label: 'The Kaggle server’s health: tiers, queue' },
  { id: 'usage', method: 'GET', path: '/api/omnistack/usage', label: 'Your key’s limits and credits used today' },
  {
    id: 'text',
    method: 'POST',
    path: '/api/omnistack',
    label: 'Ask: a text answer',
    body: { text: 'In one sentence, what can you do?', outputs: ['text'], tier: 'auto', max_tokens: 200 },
  },
  {
    id: 'media',
    method: 'POST',
    path: '/api/omnistack',
    label: 'Ask: text, a picture and speech',
    body: { text: 'Draw a red rocket at sunset and say one line about it', outputs: ['text', 'image', 'audio'], tier: 'auto', max_tokens: 120 },
  },
  {
    id: 'file',
    method: 'POST',
    path: '/api/omnistack',
    label: 'Ask about a file (base64)',
    body: { text: 'Read this note and give it a title', outputs: ['text'], tier: 'auto', files: [{ name: 'note.txt', mime: 'text/plain', data: 'U2hpcCBsb2c6IGRvY2tlZCBhdCB0aGUgc3RhdGlvbiwgcmVmdWVsbGVkLCBsZWZ0IGF0IDA2OjAwLg==' }] },
  },
  { id: 'job', method: 'GET', path: '/api/omnistack/jobs/{job_id}', label: 'A queued answer (after a 202)' },
  {
    id: 'vault-put',
    method: 'POST',
    path: '/api/omnistack/vault',
    label: 'Vault: keep the URL and key on the server for a while, get a token',
    body: { omnistack: { url: 'https://your-tunnel.ngrok-free.app', key: 'omni_…' }, ttlSec: 3600 },
  },
  { id: 'vault-get', method: 'GET', path: '/api/omnistack/vault', label: 'Vault: what it holds (masked) and until when' },
  { id: 'vault-delete', method: 'DELETE', path: '/api/omnistack/vault', label: 'Vault: wipe it now' },
  { id: 'keys-info', method: 'GET', path: '/api/keys', label: 'Key setup: the steps, and whether tokens survive restarts' },
  {
    id: 'kaggle-check',
    method: 'POST',
    path: '/api/keys/kaggle/check',
    label: 'Key setup 1: check a Kaggle key, list its Omnistack notebooks',
    body: { kaggle: { username: 'your-kaggle-name', token: 'KGAT_…' } },
  },
  {
    id: 'omnistack-find',
    method: 'POST',
    path: '/api/keys/omnistack/find',
    label: 'Key setup 2: find the Omnistack URL from the notebook on Kaggle',
    body: { kaggle: { username: 'your-kaggle-name', token: 'KGAT_…' }, notebook: 'your-kaggle-name/omnistack-2-rest-api' },
  },
  {
    id: 'omnistack-mint',
    method: 'POST',
    path: '/api/keys/omnistack/mint',
    label: 'Key setup 2: make a new omni_… key with the admin key',
    body: { url: 'https://your-tunnel.trycloudflare.com', adminKey: 'admin_…', name: 'my laptop' },
  },
  {
    id: 'token-create',
    method: 'POST',
    path: '/api/keys/token',
    label: 'Key setup 3: seal the Kaggle key + Omnistack keys into one secret token',
    body: { kaggle: { username: 'your-kaggle-name', token: 'KGAT_…' }, omnistack: { url: 'https://your-tunnel.trycloudflare.com', key: 'omni_…' }, name: 'my laptop', days: 30 },
  },
  {
    id: 'auto',
    method: 'POST',
    path: '/api/keys/auto',
    label: 'Key setup in one call: Kaggle key (+ admin key) -> URL, omni key, token',
    body: { kaggle: { username: 'your-kaggle-name', token: 'KGAT_…' }, adminKey: 'admin_… (optional)', name: 'my laptop', days: 30 },
  },
  { id: 'token-get', method: 'GET', path: '/api/keys/token', label: 'Token: what it holds (masked), until when' },
  { id: 'token-revoke', method: 'DELETE', path: '/api/keys/token', label: 'Token: revoke it now' },
];
export const ENDPOINT_BY_ID = Object.fromEntries(ENDPOINTS.map((e) => [e.id, e]));

/** The example body of an endpoint as editable JSON text ('' for GET / DELETE). */
export const exampleBody = (ep) => (ep?.body ? JSON.stringify(ep.body, null, 2) : '');

/**
 * One request. o: {base, bodyText, jobId, vault, conn: {url, key}, useSaved}.
 * Throws a readable Error for a bad body or a missing job id.
 */
export function buildRequest(ep, { base = '', bodyText = '', jobId = '', vault = '', conn = {}, useSaved = true } = {}) {
  if (!ep) throw new Error('Pick an endpoint.');
  let path = ep.path;
  if (path.includes('{job_id}')) {
    const id = String(jobId || '').trim();
    if (!/^[a-f0-9]{8,64}$/.test(id)) throw new Error('Paste the job_id from a 202 answer (letters a–f and digits).');
    path = path.replace('{job_id}', id);
  }
  const headers = {};
  let body;
  if (ep.method === 'POST') {
    try {
      body = JSON.stringify(JSON.parse(bodyText || '{}'));
    } catch (e) {
      throw new Error(`The body is not valid JSON: ${e.message}`);
    }
    headers['content-type'] = 'application/json';
  }
  if (useSaved && conn.token) headers.authorization = `Bearer ${conn.token}`;
  if (useSaved && conn.url) headers['x-omnistack-url'] = conn.url;
  if (useSaved && conn.key) headers['x-omnistack-key'] = conn.key;
  if (vault) headers['x-omni-vault'] = vault.trim();
  return { method: ep.method, url: `${String(base).replace(/\/+$/, '')}${path}`, headers, body };
}

const SECRET_HEADERS = { 'x-omnistack-url': 'OMNISTACK_URL', 'x-omnistack-key': 'OMNISTACK_KEY', 'x-omni-vault': 'OMNI_VAULT', authorization: 'OMNI_TOKEN' };
/** A secret header's value as each language reads an environment variable ("Bearer " kept). */
function envRef(k, lang) {
  const name = SECRET_HEADERS[k];
  const pre = k === 'authorization' ? 'Bearer ' : '';
  if (lang === 'ps') return pre ? '"' + pre + '$env:' + name + '"' : '$env:' + name;
  if (lang === 'js') return pre ? '`' + pre + '${process.env.' + name + '}`' : 'process.env.' + name;
  return pre + '$' + name;
}

/** The body for a snippet: the vault's key replaced too, so nothing secret is ever copied. */
function safeBody(body) {
  if (!body) return body;
  try {
    const o = JSON.parse(body);
    if (o?.omnistack && typeof o.omnistack === 'object') {
      if (o.omnistack.key) o.omnistack.key = '$OMNISTACK_KEY';
      if (o.omnistack.url) o.omnistack.url = '$OMNISTACK_URL';
    }
    if (o?.kaggle && typeof o.kaggle === 'object') {
      if (o.kaggle.token) o.kaggle.token = '$KAGGLE_API_TOKEN';
      if (o.kaggle.key) o.kaggle.key = '$KAGGLE_KEY';
    }
    if (o?.adminKey) {
      o.adminKey = '$OMNISTACK_ADMIN_KEY';
      if (typeof o.url === 'string') o.url = '$OMNISTACK_URL';
    }
    return JSON.stringify(o);
  } catch {
    return body;
  }
}

/** bash / zsh / Git Bash. */
export function toCurl(req) {
  const lines = [`curl -sS -X ${req.method} "${req.url}"`];
  for (const [k, v] of Object.entries(req.headers)) lines.push(`  -H "${k}: ${SECRET_HEADERS[k] ? envRef(k, 'sh') : v}"`);
  const b = safeBody(req.body);
  if (b) lines.push(`  -d '${b.replace(/'/g, "'\\''")}'`);
  return lines.join(' \\\n');
}

/** Windows PowerShell 5.1 and PowerShell 7. */
export function toPowerShell(req) {
  const h = Object.entries(req.headers).filter(([k]) => k !== 'content-type').map(([k, v]) => `'${k}' = ${SECRET_HEADERS[k] ? envRef(k, 'ps') : `'${v}'`}`);
  const lines = [];
  if (h.length) lines.push(`$headers = @{ ${h.join('; ')} }`);
  const b = safeBody(req.body)?.replace(/"\$([A-Z_]+)"/g, '"$env:$1"');
  if (b) lines.push(`$body = @'\n${b}\n'@`);
  const parts = [`Invoke-RestMethod -Method ${req.method} -Uri '${req.url}'`];
  if (h.length) parts.push('-Headers $headers');
  if (b) parts.push("-ContentType 'application/json' -Body $body");
  lines.push(`${parts.join(' ')} | ConvertTo-Json -Depth 8`);
  return lines.join('\n');
}

/** Node 18+ or a browser console. */
export function toFetch(req) {
  const h = Object.entries(req.headers).map(([k, v]) => `    '${k}': ${SECRET_HEADERS[k] ? envRef(k, 'js') : `'${v}'`},`);
  const lines = [`const res = await fetch('${req.url}', {`, `  method: '${req.method}',`];
  if (h.length) lines.push('  headers: {', ...h, '  },');
  const b = safeBody(req.body);
  if (b) lines.push(`  body: JSON.stringify(${b.replace(/"\$([A-Z_]+)"/g, 'process.env.$1')}),`);
  lines.push('});', "console.log(res.status, res.headers.get('retry-after') || '', await res.json());");
  return lines.join('\n');
}

/** Long base64 strings -> a short label, so a picture does not fill the screen with letters. */
export function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k === 'data' && typeof v === 'string' && v.length > 120) out[k] = `<base64${value.mime_type || value.mime ? ` ${value.mime_type || value.mime}` : ''}, ${((v.length * 3) / 4 / 1024).toFixed(1)} kB>`;
    else out[k] = redact(v);
  }
  return out;
}

/** The media in an answer, for the preview: [{kind, mime, data}]. */
export function mediaOf(json) {
  const o = json?.output;
  if (!o || typeof o !== 'object') return [];
  return ['image', 'audio', 'video']
    .filter((k) => o[k] && typeof o[k].data === 'string' && o[k].data)
    .map((k) => ({ kind: k, mime: o[k].mime_type || `${k}/*`, data: o[k].data }));
}
