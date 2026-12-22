/**
 * Minimal MCP client over Streamable HTTP (JSON-RPC 2.0 POST; the reply is JSON or an SSE stream).
 * initialize -> notifications/initialized -> tools/list -> tools/call. The server must allow this
 * page's origin (CORS); otherwise route it through the Omni API relay.
 */
const PROTOCOL = '2025-06-18';

export class McpClient {
  constructor({ url, token = '', name = 'mcp', fetchImpl } = {}) {
    if (!/^https?:\/\//i.test(url || '')) throw new Error('MCP URL must start with http(s)://');
    this.url = url;
    this.token = token;
    this.name = name;
    this.fetch = fetchImpl || ((...a) => fetch(...a));
    this.session = null;
    this.version = PROTOCOL;
    this.seq = 0;
    this.ready = null;
    this.tools = [];
  }

  async _post(body, { notify = false } = {}) {
    const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    if (this.session) headers['mcp-session-id'] = this.session;
    if (this.ready) headers['mcp-protocol-version'] = this.version;
    const r = await this.fetch(this.url, { method: 'POST', headers, body: JSON.stringify(body) });
    const sid = r.headers.get('mcp-session-id');
    if (sid) this.session = sid;
    if (notify) return null;
    if (!r.ok) throw new Error(`MCP ${this.name}: HTTP ${r.status}`);
    const type = r.headers.get('content-type') || '';
    const text = await r.text();
    const msgs = type.includes('text/event-stream') ? parseSSE(text) : text ? [JSON.parse(text)] : [];
    const reply = msgs.find((m) => m && m.id === body.id) || msgs.find((m) => m && (m.result || m.error));
    if (!reply) throw new Error(`MCP ${this.name}: no reply to ${body.method}`);
    if (reply.error) throw new Error(`MCP ${this.name}: ${reply.error.message || 'error'} (${reply.error.code})`);
    return reply.result;
  }

  call(method, params) {
    return this._post({ jsonrpc: '2.0', id: ++this.seq, method, params });
  }

  async connect() {
    if (!this.ready) {
      this.ready = (async () => {
        const res = await this.call('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'omni-workspace', version: '1.0.0' } });
        this.version = res.protocolVersion || PROTOCOL;
        this.serverInfo = res.serverInfo || {};
        await this._post({ jsonrpc: '2.0', method: 'notifications/initialized' }, { notify: true });
        return res;
      })().catch((e) => {
        this.ready = null;
        throw e;
      });
    }
    return this.ready;
  }

  async listTools() {
    await this.connect();
    const tools = [];
    let cursor;
    do {
      const res = await this.call('tools/list', cursor ? { cursor } : {});
      tools.push(...(res.tools || []));
      cursor = res.nextCursor;
    } while (cursor && tools.length < 500);
    this.tools = tools;
    return tools;
  }

  async callTool(name, args) {
    await this.connect();
    const res = await this.call('tools/call', { name, arguments: args || {} });
    const text = (res.content || []).map((c) => (c.type === 'text' ? c.text : c.type === 'resource' ? c.resource?.text || `[resource ${c.resource?.uri}]` : `[${c.type}]`)).join('\n');
    return { text: text || JSON.stringify(res.structuredContent ?? res), isError: !!res.isError };
  }
}

/** Parse an SSE body into JSON messages (data lines joined per event). */
export function parseSSE(text) {
  const out = [];
  for (const ev of text.split(/\r?\n\r?\n/)) {
    const data = ev.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n');
    if (!data) continue;
    try {
      out.push(JSON.parse(data));
    } catch {}
  }
  return out;
}

/** Tool names must be [a-zA-Z0-9_-]{1,64} for every provider. */
export function mcpToolName(serverName, tool) {
  return `mcp_${String(serverName).replace(/[^a-zA-Z0-9]+/g, '').slice(0, 16)}_${String(tool).replace(/[^a-zA-Z0-9_-]+/g, '_')}`.slice(0, 64);
}
