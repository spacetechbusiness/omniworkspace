/**
 * Key setup through the Omni API (/api/keys): first the Kaggle key, then the Omnistack keys, then
 * one sealed Omni token (omt1.…) that holds both. The token is kept in this browser like the other
 * keys (AI Studio's "remember on this device"), and sent as Authorization: Bearer to /api/omnistack
 * and the Kaggle relay; the server opens it and uses the keys inside.
 *
 *   keysInfo(base)                       -> {tokens: {persistent, maxDays}, admin, serverOmnistack}
 *   checkKaggle(base, kaggle)            -> {username, notebooks, omnistack: [{ref, title}]}
 *   findOmnistack(base, kaggle, notebook)-> {notebook, status, url, foundIn, health, hint}
 *   mintOmniKey(base, {url, adminKey})   -> {key, masked}   (the admin key is not kept anywhere)
 *   createToken(base, {kaggle, omnistack, name, days}) -> {token, id, expiresAt, holds}
 *   tokenInfo(base, token) / revokeToken(base, token)
 */
export class KeysError extends Error {
  constructor(message, { status = 0, code = '' } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call(base, path, { method = 'GET', body, token, fetchImpl = (...a) => fetch(...a) } = {}) {
  if (!base) throw new KeysError('Key setup needs the Omni API (the server edition, or an API URL in settings).', { code: 'no_api' });
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  let r;
  try {
    r = await fetchImpl(`${base}/api/keys${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (e) {
    throw new KeysError(`The Omni API did not answer (${e.message}). On Render's free plan the first call after a pause can take a minute.`, { code: 'unreachable' });
  }
  if (r.status === 204) return {};
  const text = await r.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text.slice(0, 200) };
  }
  if (r.status === 404 && !data.code) throw new KeysError('This Omni API has no key setup yet (it runs an older version: redeploy it).', { status: 404, code: 'old_server' });
  if (!r.ok) throw new KeysError(data.error || `HTTP ${r.status}`, { status: r.status, code: data.code || '' });
  return data;
}

/** {username, token|key} from what a person typed: a token, a kaggle.json, or username + key. */
export function kaggleCreds({ username = '', secret = '' } = {}) {
  const s = String(secret || '').trim();
  if (s.startsWith('{')) {
    try {
      const j = JSON.parse(s);
      if (j.username && j.key) return { username: String(j.username).trim(), key: String(j.key).trim() };
    } catch {}
  }
  const u = String(username || '').trim();
  if (/^[a-f0-9]{32}$/i.test(s)) return { username: u, key: s };
  return { username: u, token: s };
}

export const keysInfo = (base, o) => call(base, '', o);
export const checkKaggle = (base, kaggle, o) => call(base, '/kaggle/check', { method: 'POST', body: { kaggle }, ...o });
export const findOmnistack = (base, kaggle, notebook, o) => call(base, '/omnistack/find', { method: 'POST', body: { kaggle, notebook }, ...o });
export const mintOmniKey = (base, { url, adminKey, name }, o) => call(base, '/omnistack/mint', { method: 'POST', body: { url, adminKey, name }, ...o });
/** All steps in one call: {kaggle, adminKey?, omnistack: {key}?, notebook?, name, days} -> {token, ready, steps, holds}. */
export const autoSetup = (base, body, o) => call(base, '/auto', { method: 'POST', body, ...o });
export const createToken = (base, body, o) => call(base, '/token', { method: 'POST', body, ...o });
export const tokenInfo = (base, token, o) => call(base, '/token', { token, ...o });
export const revokeToken = (base, token, o) => call(base, '/token', { method: 'DELETE', token, ...o });
