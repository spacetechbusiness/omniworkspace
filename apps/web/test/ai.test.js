import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAdapter, buildPrompt, parseCalls, compact, PROVIDERS } from '../src/ai/providers.js';
import { runAgent, validate } from '../src/ai/agent.js';
import { McpClient, parseSSE, mcpToolName } from '../src/ai/mcp.js';

const TOOLS = [
  { name: 'get_workspace', description: 'board summary', schema: { type: 'object', properties: {}, required: [], additionalProperties: false }, run: async () => '{"windows":2}' },
  { name: 'run_command', description: 'run', mutates: true, schema: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'], additionalProperties: false }, run: async ({ command }) => `ran ${command}` },
];

function fakeFetch(handler) {
  const seen = [];
  const f = async (url, init = {}) => {
    seen.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
    const { status = 200, json, text, headers = {} } = await handler(url, init, seen.length);
    const body = text ?? JSON.stringify(json);
    return { ok: status < 400, status, headers: new Headers({ 'content-type': 'application/json', ...headers }), text: async () => body };
  };
  f.seen = seen;
  return f;
}

/** A stand-in for Omnistack's ask(): records each prompt, replays scripted replies. */
function fakeAsk(replies) {
  const prompts = [];
  const askImpl = async ({ text, outputs, tier, extra }) => {
    prompts.push({ text, outputs, tier, extra });
    return { text: replies.shift() ?? 'done', tier: 'light' };
  };
  return { prompts, askImpl };
}

test('Omnistack is the only provider; tiers are its models', () => {
  assert.deepEqual(Object.keys(PROVIDERS), ['omnistack']);
  assert.deepEqual(PROVIDERS.omnistack.models, ['auto', 'light', 'medium', 'high', 'best']);
  assert.throws(() => createAdapter('claude'), /unknown provider/);
});

test('prompt: system, the tools with their arguments, the conversation, the request; only new results', () => {
  const p = buildPrompt('Be brief.', TOOLS, [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'hello' }, { role: 'user', text: 'how many windows?' }, { role: 'assistant', text: 'CALL get_workspace {}' }, { role: 'results', text: '- get_workspace: 2' }]);
  assert.match(p, /^Be brief\.\n\n\[Tools\]/);
  assert.match(p, /- run_command: run Arguments: \{"command": string\}/);
  assert.match(p, /\[Conversation\]\nUser: hi\nAssistant: hello/);
  assert.match(p, /\[Request\]\nhow many windows\?/);
  assert.match(p, /\[Tool results\]\n\(you said\) CALL get_workspace \{\}\n- get_workspace: 2$/);
  assert.equal(compact({ type: 'object', properties: { a: { type: 'array', items: { type: 'string', enum: ['x', 'y'] } } } }), '{"a"?: ["x"|"y", …]}');
});

test('CALL lines become tool calls; bad JSON is marked for the loop', () => {
  const r = parseCalls('Sure.\nCALL run_command {"command": "open calendar"}\nCALL get_workspace\nCALL x {nope}');
  assert.equal(r.text, 'Sure.');
  assert.deepEqual(r.calls.map((c) => [c.name, c.input]), [['run_command', { command: 'open calendar' }], ['get_workspace', {}], ['x', { __invalid: '{nope}' }]]);
  assert.deepEqual(parseCalls('no tools here').calls, []);
});

test('Omnistack adapter through the agent loop: call, approve, results back, final answer', async () => {
  const { prompts, askImpl } = fakeAsk(['Opening it.\nCALL run_command {"command": "open calendar"}', 'Your calendar is open.']);
  const events = [];
  const adapter = createAdapter('omnistack', { system: 'S', tools: TOOLS, model: 'high', askImpl });
  const r = await runAgent({ adapter, prompt: 'show my calendar', tools: TOOLS, approve: async () => true, onEvent: (e) => events.push(e.type) });
  assert.equal(r.text, 'Your calendar is open.');
  assert.deepEqual(events, ['text', 'call', 'result', 'text', 'done']);
  assert.equal(prompts.length, 2);
  assert.equal(prompts[0].tier, 'high');
  assert.deepEqual(prompts[0].outputs, ['text']);
  assert.match(prompts[1].text, /\[Tool results\][\s\S]*- run_command: ran open calendar/);
  assert.equal(createAdapter('omnistack', { model: 'bogus', askImpl }).step.length, 0);
});

test('agent loop: approval, unknown tool, invalid arguments, max steps', async () => {
  const seen = [];
  const scripted = (steps) => ({
    user() {},
    async step() {
      return steps.shift() || { text: 'end', calls: [], stop: 'end' };
    },
    results(rs) {
      seen.push(...rs);
    },
  });
  let asked = 0;
  await runAgent({
    adapter: scripted([{ text: '', stop: 'tool_use', calls: [{ id: '1', name: 'run_command', input: { command: 'close' } }, { id: '2', name: 'nope', input: {} }, { id: '3', name: 'run_command', input: {} }, { id: '4', name: 'get_workspace', input: { extra: 1 } }] }]),
    prompt: 'x',
    tools: TOOLS,
    approve: async () => (asked++, false),
  });
  assert.equal(asked, 1, 'only the mutating, valid call asks');
  assert.match(seen[0].output, /declined/);
  assert.match(seen[1].output, /Unknown tool/);
  assert.match(seen[2].output, /missing "command"/);
  assert.match(seen[3].output, /unexpected "extra"/);
  const loop = await runAgent({ adapter: { user() {}, step: async () => ({ text: '', stop: 'tool_use', calls: [{ id: 'x', name: 'get_workspace', input: {} }] }), results() {} }, prompt: 'x', tools: TOOLS, maxSteps: 3 });
  assert.equal(loop.stop, 'max_steps');
  assert.equal(validate({ type: 'integer' }, 1.5), 'expected an integer');
});

test('MCP client: initialize over SSE, session id, protocol header, tools/list paging, tools/call', async () => {
  const f = fakeFetch((url, init, n) => {
    const body = JSON.parse(init.body);
    if (body.method === 'initialize') return { headers: { 'content-type': 'text/event-stream', 'mcp-session-id': 'sess-9' }, text: `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18', serverInfo: { name: 'demo' } } })}\n\n` };
    if (body.method === 'notifications/initialized') return { status: 202, text: '' };
    if (body.method === 'tools/list' && !body.params.cursor) return { json: { jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'search.docs', description: 'find', inputSchema: { type: 'object', properties: { q: { type: 'string' } } } }], nextCursor: 'p2' } } };
    if (body.method === 'tools/list') return { json: { jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'echo', annotations: { readOnlyHint: true } }] } } };
    if (body.method === 'tools/call') return { json: { jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: `you said ${body.params.arguments.q}` }] } } };
    return { status: 500, text: 'x' };
  });
  const c = new McpClient({ url: 'https://mcp.example/mcp', token: 'tok', name: 'Docs Hub', fetchImpl: f });
  const tools = await c.listTools();
  assert.deepEqual(tools.map((t) => t.name), ['search.docs', 'echo']);
  const r = await c.callTool('search.docs', { q: 'hi' });
  assert.equal(r.text, 'you said hi');
  const later = f.seen.find((s) => s.body.method === 'tools/call');
  assert.equal(later.init.headers['mcp-session-id'], 'sess-9');
  assert.equal(later.init.headers['mcp-protocol-version'], '2025-06-18');
  assert.equal(later.init.headers.authorization, 'Bearer tok');
  assert.equal(f.seen[0].init.headers['mcp-protocol-version'], undefined, 'no version header before initialize');
  assert.equal(mcpToolName('Docs Hub', 'search.docs'), 'mcp_DocsHub_search_docs');
  assert.deepEqual(parseSSE('data: {"a":1}\n\n: comment\n\ndata: {"b"\ndata: :2}\n\n'), [{ a: 1 }, { b: 2 }]);
  assert.throws(() => new McpClient({ url: 'ftp://x' }), /http/);
});
