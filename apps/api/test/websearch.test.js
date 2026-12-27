// Web search, page reading and MCP / UTCP discovery: a real server, a fake internet (no traffic
// leaves the machine), and the SSRF guard on every address.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { parseDuckDuckGo, htmlToText, isUtcpManual, endpointUrls, TtlCache, searchEngines } from '../src/web.js';

let server;
let base;
let dir;
const hits = [];

const DDG = `<div class="result"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fa&amp;rut=x">Example <b>A</b></a>
<a class="result__snippet" href="x">The first &amp; best result.</a></div>
<div class="result"><a class="result__a" href="https://example.org/b">Example B</a><a class="result__snippet">Second.</a></div>`;
const MANUAL = { utcp_version: '1.0.1', name: 'weather', tools: [{ name: 'get_weather', description: 'Weather for a city', inputs: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] }, tool_call_template: { call_template_type: 'http', url: 'https://api.weather.example/v1/{city}', http_method: 'GET' } }] };

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } });
const fakeFetch = async (url, init = {}) => {
  hits.push({ url, method: init.method || 'GET' });
  const u = new URL(url);
  if (u.hostname === 'html.duckduckgo.com') return new Response(u.searchParams.get('q') === 'nothing' ? '<html></html>' : DDG, { headers: { 'content-type': 'text/html' } });
  if (u.hostname === 'en.wikipedia.org') return json({ query: { search: u.searchParams.get('srsearch') === 'nothing' ? [] : [{ title: 'Rocket', snippet: 'a <span>vehicle</span>' }] } });
  if (u.hostname === 'page.example') {
    if (u.pathname === '/moved') return new Response('', { status: 302, headers: { location: 'https://page.example/article' } });
    if (u.pathname === '/to-private') return new Response('', { status: 302, headers: { location: 'https://evil.example/' } });
    return new Response('<html><head><title>An &amp; article</title><script>bad()</script></head><body><h1>Hello</h1><p>World of <b>rockets</b>.</p><style>x{}</style></body></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
  if (u.hostname === 'tools.example') {
    if (u.pathname === '/' ) return new Response('<html><body><a href="/docs/mcp">MCP endpoint</a> <a href="https://tools.example/utcp">manual</a></body></html>', { headers: { 'content-type': 'text/html' } });
    if (u.pathname === '/docs/mcp' && init.method === 'POST') return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-06-18', serverInfo: { name: 'Tools MCP' } } })}\n\n`, { headers: { 'content-type': 'text/event-stream' } });
    if (u.pathname === '/mcp' && init.method === 'POST') return json({ error: 'unauthorized' }, 401, { 'www-authenticate': 'Bearer resource_metadata="https://tools.example/.well-known/oauth-protected-resource"' });
    if (u.pathname === '/utcp') return json(MANUAL);
    return new Response('not found', { status: 404 });
  }
  if (u.hostname === 'registry.modelcontextprotocol.io') {
    return json({ servers: [
      { server: { name: 'io.github.example/weather', title: 'Weather', description: 'Forecasts', version: '1.2.0', remotes: [{ type: 'streamable-http', url: 'https://weather.example/mcp' }] } },
      { name: 'old/sse', description: 'Old', remotes: [{ type: 'sse', url: 'https://old.example/sse' }] },
      { server: { name: 'templated', remotes: [{ type: 'streamable-http', url: 'https://{tenant}.example/mcp' }] } },
      { server: { name: 'local-only', packages: [{ registryType: 'npm' }] } },
    ] });
  }
  return new Response('no', { status: 404 });
};
const fakeResolve = async (host) => (host === 'evil.example' ? [{ address: '192.168.1.10' }] : [{ address: '93.184.216.34' }]);

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'omni-websearch-'));
  const app = createApp({ dataDir: dir, relayFetch: fakeFetch, relayResolve: fakeResolve, web: { env: {} } });
  await new Promise((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((r) => server.close(r));
  await rm(dir, { recursive: true, force: true });
});

test('parsers: DuckDuckGo results, HTML to text, UTCP manuals, endpoint URLs', () => {
  assert.deepEqual(parseDuckDuckGo(DDG), [
    { title: 'Example A', url: 'https://example.com/a', snippet: 'The first & best result.' },
    { title: 'Example B', url: 'https://example.org/b', snippet: 'Second.' },
  ]);
  const t = htmlToText('<title>T &amp; U</title><script>x()</script><p>One</p><p>Two&nbsp;three</p>');
  assert.equal(t.title, 'T & U');
  assert.equal(t.text, 'One\nTwo three');
  assert.ok(isUtcpManual(MANUAL));
  assert.ok(!isUtcpManual({ tools: [{ name: 'x' }] }));
  assert.deepEqual([...endpointUrls({ name: 'x', transport: { type: 'streamable-http', url: 'https://a.example/mcp' }, homepage: 'https://a.example' })], ['https://a.example/mcp']);
  assert.deepEqual(searchEngines({}), ['duckduckgo', 'wikipedia']);
  assert.deepEqual(searchEngines({ BRAVE_API_KEY: 'k', SEARXNG_URL: 'https://s' }), ['brave', 'searxng', 'duckduckgo', 'wikipedia']);
  const c = new TtlCache(2, 1000);
  c.set('a', 1, 0);
  c.set('b', 2, 0);
  c.set('c', 3, 0);
  assert.equal(c.get('a', 1), undefined); // evicted
  assert.equal(c.get('c', 1), 3);
  assert.equal(c.get('c', 2000), undefined); // expired
});

test('search: DuckDuckGo first, Wikipedia when it has nothing, cached, needs q', async () => {
  const r = await (await fetch(`${base}/api/web/search?q=rockets`)).json();
  assert.equal(r.engine, 'duckduckgo');
  assert.equal(r.results.length, 2);
  hits.length = 0;
  const again = await (await fetch(`${base}/api/web/search?q=rockets`)).json();
  assert.equal(again.cached, true);
  assert.equal(hits.length, 0);
  const w = await (await fetch(`${base}/api/web/search?q=${encodeURIComponent('rocket science')}`)).json();
  assert.equal(w.engine, 'duckduckgo');
  const none = await (await fetch(`${base}/api/web/search?q=nothing`)).json();
  assert.deepEqual(none.results, []);
  assert.equal((await fetch(`${base}/api/web/search`)).status, 400);
});

test('read: HTML becomes text, redirects are followed and re-checked, private hosts refused', async () => {
  const p = await (await fetch(`${base}/api/web/read?url=${encodeURIComponent('https://page.example/moved')}`)).json();
  assert.equal(p.url, 'https://page.example/article');
  assert.equal(p.title, 'An & article');
  assert.match(p.text, /Hello\nWorld of rockets\./);
  assert.doesNotMatch(p.text, /bad\(\)/);
  assert.equal((await fetch(`${base}/api/web/read?url=${encodeURIComponent('https://page.example/to-private')}`)).status, 403);
  assert.equal((await fetch(`${base}/api/web/read?url=${encodeURIComponent('https://evil.example/')}`)).status, 403);
  assert.equal((await fetch(`${base}/api/web/read?url=${encodeURIComponent('http://page.example/')}`)).status, 400);
  assert.equal((await fetch(`${base}/api/web/read?url=${encodeURIComponent('https://localhost/')}`)).status, 403);
});

test('discover at a link: an MCP endpoint, one that wants a token, and a UTCP manual', async () => {
  const r = await (await fetch(`${base}/api/discover?url=${encodeURIComponent('https://tools.example/')}`)).json();
  const by = Object.fromEntries(r.candidates.map((c) => [c.url, c]));
  assert.equal(by['https://tools.example/docs/mcp'].kind, 'mcp');
  assert.equal(by['https://tools.example/docs/mcp'].name, 'Tools MCP');
  assert.equal(by['https://tools.example/docs/mcp'].version, '2025-06-18');
  assert.equal(by['https://tools.example/mcp'].auth, 'oauth');
  assert.equal(by['https://tools.example/utcp'].kind, 'utcp');
  assert.deepEqual(by['https://tools.example/utcp'].tools, ['get_weather']);
  assert.equal((await fetch(`${base}/api/discover?url=${encodeURIComponent('https://evil.example/')}`)).status, 403);
  assert.equal((await fetch(`${base}/api/discover`)).status, 400);
});

test('discover by words: the MCP registry, remote endpoints only, old SSE marked, templates skipped', async () => {
  const r = await (await fetch(`${base}/api/discover?q=weather`)).json();
  assert.deepEqual(r.candidates.map((c) => [c.name, c.url, c.supported]), [
    ['Weather', 'https://weather.example/mcp', true],
    ['old/sse', 'https://old.example/sse', false],
  ]);
  assert.equal(r.candidates[0].source, 'MCP registry');
});

test('the web routes do not touch the rest of the API', async () => {
  const h = await fetch(`${base}/api/health`);
  assert.equal(h.status, 200);
  assert.equal(h.headers.get('ratelimit-limit') === '40', false);
});
