import { test } from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { createAdapter, geminiSchema, listModels } from '../src/ai/providers.js';
import { runAgent, validate } from '../src/ai/agent.js';
import { McpClient, parseSSE, mcpToolName } from '../src/ai/mcp.js';

const TOOLS = [
  { name: 'get_workspace', description: 'board summary', schema: { type: 'object', properties: {}, required: [], additionalProperties: false }, run: async () => '{"windows":2}' },
  { name: 'run_command', description: 'run', mutates: true, schema: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'], additionalProperties: false }, run: async ({ command }) => `ran ${command}` },
];

/** A stand-in for the Anthropic client that records requests and replays scripted responses. */
function fakeClaude(responses) {
  const calls = [];
  const create = (kind) => async (params) => {
    calls.push({ kind, params: structuredClone(params) });
    const r = responses.shift();
    if (r instanceof Error) throw r;
    return r;
  };
  return { calls, messages: { create: create('messages') }, beta: { messages: { create: create('beta') } }, models: { list: async () => ({ data: [{ id: 'claude-opus-5-5' }, { id: 'claude-haiku-5-5' }] }) } };
}

test('Claude adapter: SDK request shape, refusal fallbacks on Opus 5.5, tool_result round trip', async () => {
  const client = fakeClaude([
    { model: 'claude-opus-5-5', stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'text', text: 'Looking.' }, { type: 'tool_use', id: 'tu_1', name: 'get_workspace', input: {} }] },
    { model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Two windows.' }] },
  ]);
  const events = [];
  const r = await runAgent({ adapter: createAdapter('claude', { client, model: 'claude-opus-5-5', system: 'sys', tools: TOOLS, effort: 'high' }), prompt: 'what is open?', tools: TOOLS, onEvent: (e) => events.push(e.type) });
  assert.equal(r.text, 'Two windows.');
  assert.equal(client.calls.length, 2);
  const p = client.calls[0];
  assert.equal(p.kind, 'beta', 'Opus 5.5 goes through beta.messages for server-side fallbacks');
  assert.deepEqual(p.params.betas, ['server-side-fallback-2026-07-01']);
  assert.equal(p.params.fallbacks, 'default');
  assert.equal(p.params.model, 'claude-opus-5-5');
  assert.equal(p.params.max_tokens, 16000);
  assert.deepEqual(p.params.output_config, { effort: 'high' });
  assert.equal(p.params.thinking, undefined, 'thinking omitted: adaptive by default, disabled would 400');
  assert.equal(p.params.tool_choice, undefined, 'no forced tool choice');
  assert.equal(p.params.tools[1].input_schema.required[0], 'command');
  const second = client.calls[1].params.messages;
  assert.equal(second[1].role, 'assistant');
  assert.equal(second[1].content[0].type, 'thinking', 'assistant content passed back unchanged');
  assert.deepEqual(second[2].content, [{ type: 'tool_result', tool_use_id: 'tu_1', content: '{"windows":2}' }]);
  assert.deepEqual(events, ['text', 'call', 'result', 'text', 'done']);
});

test('Claude adapter: older model uses plain messages.create without effort; refusal and typed errors', async () => {
  const client = fakeClaude([{ model: 'claude-haiku-4-5', stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'cyber' }, content: [] }]);
  const r = await runAgent({ adapter: createAdapter('claude', { client, model: 'claude-haiku-4-5', tools: [] }), prompt: 'x', tools: [] });
  assert.equal(client.calls[0].kind, 'messages');
  assert.equal(client.calls[0].params.output_config, undefined);
  assert.equal(r.refusal, 'cyber');
  const err = new Anthropic.AuthenticationError(401, { error: { message: 'bad key' } }, 'bad key', new Headers());
  const bad = createAdapter('claude', { client: fakeClaude([err]), model: 'claude-opus-5-5' });
  bad.user('hi');
  await assert.rejects(bad.step(), /rejected the API key/);
  assert.deepEqual(await listModels('claude', { client: fakeClaude([]) }), ['claude-opus-5-5', 'claude-haiku-5-5']);
});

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

test('OpenAI and Grok adapters: function tools, tool_calls, role=tool results, relay URL', async () => {
  const replies = [
    { choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'run_command', arguments: '{"command":"arrange grid"}' } }] } }] },
    { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'Arranged.' } }] },
  ];
  const fetchImpl = fakeFetch(() => ({ json: replies.shift() }));
  const r = await runAgent({ adapter: createAdapter('openai', { key: 'sk-test', model: 'm1', system: 'sys', tools: TOOLS, fetchImpl }), prompt: 'tidy', tools: TOOLS });
  assert.equal(r.text, 'Arranged.');
  const [a, b] = fetchImpl.seen;
  assert.equal(a.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(a.init.headers.authorization, 'Bearer sk-test');
  assert.equal(a.body.tools[1].function.name, 'run_command');
  assert.equal(a.body.messages[0].role, 'system');
  assert.deepEqual(b.body.messages.at(-1), { role: 'tool', tool_call_id: 'c1', content: 'ran arrange grid' });

  const g = fakeFetch(() => ({ json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'hi' } }] } }));
  const grok = createAdapter('grok', { key: 'xai-1', model: 'grok-x', fetchImpl: g, relay: 'https://omni-api.example/' });
  grok.user('hi');
  await grok.step();
  assert.equal(g.seen[0].url, 'https://omni-api.example/api/ai/relay/grok/chat/completions');
  assert.throws(() => createAdapter('openai', { key: 'k', model: '' }), /Pick a OpenAI model/);
  const e401 = createAdapter('openai', { key: 'bad', model: 'm', fetchImpl: fakeFetch(() => ({ status: 401, json: { error: { message: 'Incorrect API key' } } })) });
  e401.user('x');
  await assert.rejects(e401.step(), /rejected the API key \(401\)/);
});

test('Gemini adapter: schema subset, functionCall without id, functionResponse, x-goog-api-key', async () => {
  assert.deepEqual(geminiSchema({ type: 'object', additionalProperties: false, properties: { a: { type: 'string', default: 'x' } }, required: ['a'] }), { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] });
  const replies = [
    { candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ functionCall: { name: 'run_command', args: { command: 'new note' } } }] } }] },
    { candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text: 'Done.' }] } }] },
  ];
  const f = fakeFetch(() => ({ json: replies.shift() }));
  const r = await runAgent({ adapter: createAdapter('gemini', { key: 'AIza1', model: 'gem-x', system: 's', tools: TOOLS, fetchImpl: f }), prompt: 'note', tools: TOOLS });
  assert.equal(r.text, 'Done.');
  assert.equal(f.seen[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gem-x:generateContent');
  assert.equal(f.seen[0].init.headers['x-goog-api-key'], 'AIza1');
  assert.equal(f.seen[0].body.tools[0].functionDeclarations[1].parameters.additionalProperties, undefined);
  assert.deepEqual(f.seen[1].body.contents.at(-1), { role: 'user', parts: [{ functionResponse: { name: 'run_command', response: { result: 'ran new note' } } }] });
  const blocked = createAdapter('gemini', { key: 'k', model: 'g', fetchImpl: fakeFetch(() => ({ json: { promptFeedback: { blockReason: 'SAFETY' } } })) });
  blocked.user('x');
  assert.equal((await blocked.step()).stop, 'refusal');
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
