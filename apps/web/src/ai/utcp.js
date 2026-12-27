/**
 * A small UTCP client (Universal Tool Calling Protocol). A UTCP "manual" is a JSON list of tools,
 * each with an input schema and a call template saying how to call the tool's own API directly
 * (here: HTTP). There is no UTCP server in between: the call goes straight to the API.
 *
 *   manual: {utcp_version, tools: [{name, description, inputs, tool_call_template: {call_template_type:
 *            'http', url, http_method, content_type?, body_field?, auth?}}]}   (v1.0)
 *           v0.x manuals name the template tool_provider {provider_type: 'http', url, http_method}
 *
 * Calls go through the Omni API relay when there is one (no CORS problems, SSRF-guarded).
 * Supported: HTTP GET / POST / DELETE with JSON; auth by bearer token, basic, or an API key in the
 * query or the Authorization header. Other call types (CLI, gRPC, WebSocket, UDP…) are listed but not
 * callable from a browser.
 */
export const HTTP_METHODS = ['GET', 'POST', 'DELETE'];

/** A manual's tools in one shape: {name, description, schema, call: {type, url, method, …} | null, why}. */
export function readManual(manual) {
  const tools = Array.isArray(manual?.tools) ? manual.tools : [];
  return tools
    .filter((t) => t && typeof t.name === 'string')
    .map((t) => {
      const tpl = t.tool_call_template || t.tool_provider || {};
      const type = String(tpl.call_template_type || tpl.provider_type || '').toLowerCase();
      const method = String(tpl.http_method || 'GET').toUpperCase();
      const schema = t.inputs && t.inputs.type === 'object' ? t.inputs : { type: 'object', properties: t.inputs?.properties || {} };
      let why = '';
      if (type !== 'http') why = `${type || 'unknown'} calls are not possible from a browser`;
      else if (!HTTP_METHODS.includes(method)) why = `HTTP ${method} is not supported here`;
      else if (!/^https:\/\//.test(tpl.url || '')) why = 'the tool URL is not https';
      return { name: t.name, description: String(t.description || t.name).slice(0, 1000), schema, mutates: type !== 'http' || (method !== 'GET' && !t.tags?.includes?.('read-only')), call: why ? null : { url: tpl.url, method, contentType: tpl.content_type || 'application/json', bodyField: tpl.body_field || null, auth: tpl.auth || null }, why };
    });
}

/**
 * One call -> {url, init}. {path} placeholders take inputs; GET puts the rest in the query, POST in a
 * JSON body (or body_field). secret: the key for auth templates that name a variable ($API_KEY).
 */
export function buildRequest(call, input = {}, secret = '') {
  const rest = { ...input };
  let url = call.url.replace(/\{([a-zA-Z0-9_]+)\}/g, (m, k) => {
    if (rest[k] === undefined) return m;
    const v = encodeURIComponent(String(rest[k]));
    delete rest[k];
    return v;
  });
  if (/\{[a-zA-Z0-9_]+\}/.test(url)) throw new Error(`missing ${/\{([a-zA-Z0-9_]+)\}/.exec(url)[1]}`);
  const headers = { accept: 'application/json, text/plain;q=0.9' };
  const u = new URL(url);
  const a = call.auth;
  if (a) {
    const kind = String(a.auth_type || '').toLowerCase();
    const key = secret || (typeof a.api_key === 'string' && !a.api_key.startsWith('$') ? a.api_key : '');
    if (kind === 'api_key') {
      if (!key) throw new Error('this tool needs an API key: add it when you connect');
      const where = String(a.location || 'header').toLowerCase();
      if (where === 'query') u.searchParams.set(a.var_name || 'api_key', key);
      else if (/^authorization$/i.test(a.var_name || 'Authorization')) headers.authorization = /^(bearer|basic)\s/i.test(key) ? key : `Bearer ${key}`;
      else throw new Error(`the key goes in header ${a.var_name}, which the relay does not pass on; ask the provider for a bearer token`);
    } else if (kind === 'basic') {
      headers.authorization = `Basic ${btoa(`${a.username || ''}:${secret || a.password || ''}`)}`;
    } else if (kind === 'oauth2') throw new Error('OAuth2 tools need a sign-in flow, which is not supported yet');
  }
  const init = { method: call.method, headers };
  if (call.method === 'GET' || call.method === 'DELETE') {
    for (const [k, v] of Object.entries(rest)) if (v !== undefined && v !== null) u.searchParams.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  } else {
    headers['content-type'] = call.contentType || 'application/json';
    const payload = call.bodyField && rest[call.bodyField] !== undefined ? rest[call.bodyField] : rest;
    init.body = typeof payload === 'string' ? payload : JSON.stringify(payload);
  }
  return { url: u.href, init };
}

/** Send one request (through the relay when given). Returns the reply as text. */
export async function callUtcp(call, input, { secret = '', relay = '', fetchImpl = (...a) => fetch(...a) } = {}) {
  const { url, init } = buildRequest(call, input, secret);
  const target = relay ? `${relay.replace(/\/+$/, '')}/api/mcp/relay?url=${encodeURIComponent(url)}` : url;
  const r = await fetchImpl(target, init);
  const text = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${text.slice(0, 300)}`);
  return text;
}
