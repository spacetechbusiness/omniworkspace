import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAdapter, buildPrompt, parseCalls, compact, PROVIDERS, BYOK_PROVIDERS, providerOf, pickLatest, relayBase } from '../src/ai/providers.js';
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

test('providers: Omnistack plus your own keys for Claude, OpenAI, Gemini and Grok', () => {
  assert.deepEqual(Object.keys(PROVIDERS), ['omnistack', 'claude', 'openai', 'gemini', 'grok']);
  assert.deepEqual(BYOK_PROVIDERS, ['claude', 'openai', 'gemini', 'grok']);
  assert.deepEqual(PROVIDERS.omnistack.models, ['auto', 'light', 'medium', 'high', 'best']);
  assert.equal(PROVIDERS.claude.model, 'claude-opus-5-5');
  assert.equal(providerOf({ ai: { provider: 'gemini' } }), 'gemini');
  assert.equal(providerOf({ ai: { provider: 'nope' } }), 'omnistack');
  assert.throws(() => createAdapter('nope', { key: 'k' }), /unknown provider/);
  assert.throws(() => createAdapter('openai', { key: '' }), /Add your OpenAI key/);
  assert.equal(relayBase('https://api.example/', 'claude'), 'https://api.example/api/ai/relay/anthropic');
});

test('"latest" is the newest chat model in the provider\'s own list', () => {
  assert.equal(pickLatest('openai', ['gpt-4o', 'gpt-5.2', 'gpt-5.2-mini', 'gpt-5.2-2026-03-01', 'text-embedding-3-large', 'gpt-image-1', 'gpt-5.1', 'whisper-1']), 'gpt-5.2');
  assert.equal(pickLatest('gemini', ['models/gemini-2.5-pro', 'models/gemini-3-flash', 'models/gemini-3-pro-preview', 'models/gemini-3-pro', 'models/text-embedding-004', 'models/imagen-4']), 'gemini-3-pro');
  assert.equal(pickLatest('grok', ['grok-3', 'grok-4', 'grok-4-fast', 'grok-2-image', 'grok-4-0709']), 'grok-4');
  assert.equal(pickLatest('claude', ['claude-haiku-5-5', 'claude-opus-5-5', 'claude-opus-5']), 'claude-opus-5-5');
  assert.equal(pickLatest('openai', ['text-embedding-3-small']), null);
});

test('OpenAI / Grok adapter: "latest" resolved once, tools as functions, results back', async () => {
  const f = fakeFetch((url, init, n) => {
    if (url.endsWith('/models')) return { json: { data: [{ id: 'grok-3' }, { id: 'grok-4' }] } };
    if (n === 2) return { json: { model: 'grok-4', choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'run_command', arguments: '{"command":"open calendar"}' } }] } }] } };
    return { json: { model: 'grok-4', choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'Done.' } }] } };
  });
  const a = createAdapter('grok', { key: 'xai-test', model: 'latest', system: 'Be brief.', tools: TOOLS, fetchImpl: f });
  a.user('open my calendar');
  const r1 = await a.step();
  assert.deepEqual(r1.calls, [{ id: 'c1', name: 'run_command', input: { command: 'open calendar' } }]);
  assert.equal(f.seen[1].url, 'https://api.x.ai/v1/chat/completions');
  assert.equal(f.seen[1].body.model, 'grok-4');
  assert.equal(f.seen[1].init.headers.authorization, 'Bearer xai-test');
  assert.equal(f.seen[1].body.tools[0].function.name, 'get_workspace');
  a.results([{ id: 'c1', name: 'run_command', output: 'ran open calendar' }]);
  const r2 = await a.step();
  assert.equal(r2.text, 'Done.');
  assert.equal(r2.stop, 'end');
  assert.deepEqual(f.seen[2].body.messages.at(-1), { role: 'tool', tool_call_id: 'c1', content: 'ran open calendar' });
  assert.equal(f.seen.filter((x) => x.url.endsWith('/models')).length, 1, 'the model list is asked once');
});

test('Gemini adapter: schema made Gemini-safe, function calls and responses', async () => {
  const f = fakeFetch((url, init, n) => {
    if (n === 1) return { json: { candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ functionCall: { name: 'get_workspace', args: {} } }] } }] } };
    return { json: { candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text: 'Two windows.' }] } }] } };
  });
  const a = createAdapter('gemini', { key: 'AIza-test', model: 'gemini-3-pro', tools: TOOLS, fetchImpl: f });
  a.user('how many windows?');
  const r1 = await a.step();
  assert.match(f.seen[0].url, /\/models\/gemini-3-pro:generateContent$/);
  assert.equal(f.seen[0].init.headers['x-goog-api-key'], 'AIza-test');
  assert.equal('additionalProperties' in f.seen[0].body.tools[0].functionDeclarations[0].parameters, false);
  assert.equal(r1.calls[0].name, 'get_workspace');
  a.results([{ id: r1.calls[0].id, name: 'get_workspace', output: '{"windows":2}' }]);
  const r2 = await a.step();
  assert.equal(r2.text, 'Two windows.');
  assert.deepEqual(f.seen[1].body.contents.at(-1).parts[0].functionResponse, { name: 'get_workspace', response: { result: '{"windows":2}' } });
});

test('Claude adapter: Opus 5.5 with effort and refusal fallbacks; a refusal stops the turn', async () => {
  const calls = [];
  const replies = [
    { model: 'claude-opus-5-5', stop_reason: 'tool_use', content: [{ type: 'text', text: 'Opening.' }, { type: 'tool_use', id: 't1', name: 'run_command', input: { command: 'open calendar' } }] },
    { model: 'claude-opus-5-5', stop_reason: 'refusal', stop_details: { category: 'cyber' }, content: [] },
  ];
  const create = async (p) => (calls.push(structuredClone(p)), replies.shift());
  const client = { messages: { create }, beta: { messages: { create } } };
  const a = createAdapter('claude', { client, system: 'Be brief.', tools: TOOLS, effort: 'high' });
  a.user('open my calendar');
  const r1 = await a.step();
  assert.equal(calls[0].model, 'claude-opus-5-5');
  assert.deepEqual(calls[0].output_config, { effort: 'high' });
  assert.deepEqual(calls[0].betas, ['server-side-fallback-2026-07-01']);
  assert.equal(calls[0].fallbacks, 'default');
  assert.equal(calls[0].tools[0].input_schema.type, 'object');
  assert.deepEqual(r1.calls, [{ id: 't1', name: 'run_command', input: { command: 'open calendar' } }]);
  a.results([{ id: 't1', name: 'run_command', output: 'ran' }]);
  const r2 = await a.step();
  assert.equal(r2.stop, 'refusal');
  assert.equal(r2.refusal, 'cyber');
  assert.equal(calls[1].messages.at(-1).content[0].tool_use_id, 't1');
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
