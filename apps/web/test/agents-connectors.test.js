import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readManual, buildRequest, callUtcp } from '../src/ai/utcp.js';
import { planPrompt, readPlan, runTeam } from '../src/ai/team.js';
import { discoverQuery, candidateKey, connectorFrom } from '../src/ai/web.js';
import { runAgent } from '../src/ai/agent.js';

const MANUAL = {
  utcp_version: '1.0.1',
  tools: [
    { name: 'get_weather', description: 'Weather', inputs: { type: 'object', properties: { city: { type: 'string' }, units: { type: 'string' } } }, tool_call_template: { call_template_type: 'http', url: 'https://api.w.example/v1/{city}', http_method: 'GET', auth: { auth_type: 'api_key', api_key: '$W_KEY', var_name: 'key', location: 'query' } } },
    { name: 'add_item', inputs: { type: 'object', properties: { title: { type: 'string' } } }, tool_provider: { provider_type: 'http', url: 'https://api.w.example/items', http_method: 'POST' } },
    { name: 'run_cli', tool_call_template: { call_template_type: 'cli', command_name: 'ls' } },
    { name: 'patch_it', tool_call_template: { call_template_type: 'http', url: 'https://api.w.example/x', http_method: 'PATCH' } },
  ],
};

test('UTCP: a manual (v1 and v0 shapes) becomes tools; what a browser cannot call is said', () => {
  const t = readManual(MANUAL);
  assert.deepEqual(t.map((x) => [x.name, !!x.call, x.mutates]), [['get_weather', true, false], ['add_item', true, true], ['run_cli', false, true], ['patch_it', false, true]]);
  assert.match(t[2].why, /cli calls are not possible/);
  assert.match(t[3].why, /PATCH/);
});

test('UTCP: requests fill path values, put the rest in the query or the body, and add the key', () => {
  const [weather, add] = readManual(MANUAL);
  const g = buildRequest(weather.call, { city: 'Chennai', units: 'metric' }, 'k123');
  assert.equal(g.url, 'https://api.w.example/v1/Chennai?key=k123&units=metric');
  assert.equal(g.init.method, 'GET');
  assert.throws(() => buildRequest(weather.call, { city: 'X' }), /needs an API key/);
  assert.throws(() => buildRequest(weather.call, {}, 'k'), /missing city/);
  const p = buildRequest(add.call, { title: 'Hi' });
  assert.equal(p.init.body, '{"title":"Hi"}');
  assert.equal(p.init.headers['content-type'], 'application/json');
  const bearer = buildRequest({ url: 'https://a.example/x', method: 'GET', auth: { auth_type: 'api_key', var_name: 'Authorization', location: 'header' } }, {}, 'tok');
  assert.equal(bearer.init.headers.authorization, 'Bearer tok');
  assert.throws(() => buildRequest({ url: 'https://a.example/x', method: 'GET', auth: { auth_type: 'api_key', var_name: 'X-Api-Key', location: 'header' } }, {}, 'tok'), /does not pass on/);
});

test('UTCP: calls go through the relay when there is one', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => (seen.push({ url, init }), new Response('{"ok":true}', { status: 200 }));
  const [weather] = readManual(MANUAL);
  assert.equal(await callUtcp(weather.call, { city: 'Pune' }, { secret: 'k', relay: 'https://api.omni.example', fetchImpl }), '{"ok":true}');
  assert.equal(seen[0].url, `https://api.omni.example/api/mcp/relay?url=${encodeURIComponent('https://api.w.example/v1/Pune?key=k')}`);
});

test('discovery: a link or words; candidates have one key per address; connect once is marked', () => {
  assert.deepEqual(discoverQuery('look at https://tools.example/docs.'), { url: 'https://tools.example/docs' });
  assert.deepEqual(discoverQuery('github.com'), { url: 'https://github.com' });
  assert.deepEqual(discoverQuery('find a weather mcp server'), { q: 'weather' });
  assert.equal(candidateKey({ kind: 'mcp', url: 'https://A.example/mcp/' }), 'mcp:https://a.example/mcp');
  const c = connectorFrom({ kind: 'utcp', url: 'https://w.example/utcp', name: 'Weather API!' }, { once: true });
  assert.equal(c.protocol, 'utcp');
  assert.equal(c.once, true);
  assert.equal(c.name, 'Weather_API_');
});

test('agent team: plans are read strictly; at most four tasks', () => {
  assert.match(planPrompt('compare two phones and write a doc'), /\[Request\]\ncompare two phones and write a doc$/);
  assert.deepEqual(readPlan('TASK research: price of A\n1. TASK web: price of B\nTASK board: write a doc\nnoise\nTASK act: x\nTASK board: y'), [
    { role: 'research', text: 'price of A' },
    { role: 'research', text: 'price of B' },
    { role: 'board', text: 'write a doc' },
    { role: 'board', text: 'x' },
  ]);
});

test('agent team: the rules answer first with no model; one task runs as one agent', async () => {
  let asked = 0;
  const askImpl = async () => (asked++, { text: 'TASK board: open tasks' });
  const r = await runTeam({ request: 'open tasks', fast: async () => 'opened tasks', askImpl, agentImpl: async () => assert.fail('no agent') });
  assert.equal(r.via, 'rules');
  assert.equal(asked, 0);
  const one = await runTeam({ request: 'hello', tools: [{ group: 'web', name: 'web_search' }], askImpl, agentImpl: async (o) => ({ text: `agent: ${o.prompt}` }) });
  assert.equal(one.via, 'agent');
  assert.equal(one.text, 'agent: hello');
});

test('agent team: research runs in parallel, then the board agent gets the findings', async () => {
  const order = [];
  const askImpl = async () => ({ text: 'TASK research: A\nTASK research: B\nTASK board: write it up' });
  const agentImpl = async (o) => {
    order.push(`start ${o.prompt.split('\n')[0]}`);
    await new Promise((r) => setTimeout(r, o.prompt === 'A' ? 30 : 5));
    order.push(`end ${o.prompt.split('\n')[0]}`);
    if (o.prompt.startsWith('write it up')) return { text: `wrote with: ${/Research 1 \(A\):\nfound A/.test(o.prompt) && /Research 2 \(B\):\nfound B/.test(o.prompt)}` };
    assert.deepEqual(o.tools.map((t) => t.name), ['web_search']); // research gets web tools only
    return { text: `found ${o.prompt}` };
  };
  const tools = [{ group: 'web', name: 'web_search' }, { group: 'workspace', name: 'run_command' }];
  const r = await runTeam({ request: 'x', tools, askImpl, agentImpl });
  assert.equal(r.via, 'team');
  assert.equal(r.text, 'wrote with: true');
  assert.deepEqual(order.slice(0, 2), ['start A', 'start B']); // both started before either ended
  assert.equal(order.at(-1), 'end write it up');
});

const scripted = (steps) => {
  let i = 0;
  return { user() {}, results(r) { this.last = r; }, async step() { return steps[i++] || { text: 'done', stop: 'end_turn' }; } };
};

test('agent loop: read-only calls of one step run together; consent tools always ask', async () => {
  let running = 0;
  let peak = 0;
  const slow = (name) => ({ name, schema: { type: 'object', properties: {} }, run: async () => { running++; peak = Math.max(peak, running); await new Promise((r) => setTimeout(r, 10)); running--; return name; } });
  const a = scripted([{ stop: 'tool_use', calls: [{ id: '1', name: 'a', input: {} }, { id: '2', name: 'b', input: {} }, { id: '3', name: 'c', input: {} }] }]);
  await runAgent({ adapter: a, tools: [slow('a'), slow('b'), slow('c')] });
  assert.equal(peak, 3);
  assert.deepEqual(a.last.map((x) => x.output), ['a', 'b', 'c']); // in the order asked
  // a consent tool asks even with no approve function (then it is not connected)
  let ran = false;
  const consent = { name: 'connect_connector', consent: true, mutates: true, schema: { type: 'object', properties: {} }, run: async () => (ran = true) };
  const b = scripted([{ stop: 'tool_use', calls: [{ id: '1', name: 'connect_connector', input: {} }] }]);
  await runAgent({ adapter: b, tools: [consent] });
  assert.equal(ran, false);
  assert.match(b.last[0].output, /Don't connect/);
  // 'once' reaches the tool
  let got;
  const c = scripted([{ stop: 'tool_use', calls: [{ id: '1', name: 'connect_connector', input: {} }] }]);
  await runAgent({ adapter: c, tools: [{ ...consent, run: async (i, { approval }) => (got = approval, 'ok') }], approve: async () => 'once' });
  assert.equal(got, 'once');
});
