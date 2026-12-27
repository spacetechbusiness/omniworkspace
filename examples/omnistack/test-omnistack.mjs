#!/usr/bin/env node
/**
 * Omnistack REST API smoke test. Node 18+ only, no packages.
 *
 * Through the Omni API (recommended; what the app uses):
 *   OMNI_API=https://your-omni-api.onrender.com OMNISTACK_URL=https://….ngrok-free.app OMNISTACK_KEY=omni_… node examples/omnistack/test-omnistack.mjs
 *   (leave OMNISTACK_URL / OMNISTACK_KEY out when the Omni API server has its own)
 *
 * With an Omni token (AI Studio → Omnistack → Key setup, or POST /api/keys/auto) instead:
 *   OMNI_API=… OMNI_TOKEN=omt1.… node examples/omnistack/test-omnistack.mjs
 *
 * Straight to the Kaggle Omnistack server (the tunnel URL):
 *   OMNISTACK_URL=https://….ngrok-free.app OMNISTACK_KEY=omni_… node examples/omnistack/test-omnistack.mjs --direct
 *
 * Options: --media also asks for a picture and speech (6 more credits); --verbose prints whole answers.
 * Exit code 0 when every check passed. The key is never printed.
 */
const args = new Set(process.argv.slice(2));
const direct = args.has('--direct');
const media = args.has('--media');
const verbose = args.has('--verbose');
const API = (process.env.OMNI_API || 'http://127.0.0.1:8787').replace(/\/+$/, '');
const URL_ = (process.env.OMNISTACK_URL || '').replace(/\/+$/, '');
const KEY = process.env.OMNISTACK_KEY || '';
const TOKEN = process.env.OMNI_TOKEN || '';

if (direct && (!URL_ || !KEY)) {
  console.error('--direct needs OMNISTACK_URL (the tunnel URL) and OMNISTACK_KEY (omni_…).');
  process.exit(2);
}

const base = direct ? URL_ : `${API}/api/omnistack`;
const auth = direct ? { authorization: `Bearer ${KEY}` } : { ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}), ...(URL_ ? { 'x-omnistack-url': URL_ } : {}), ...(KEY ? { 'x-omnistack-key': KEY } : {}) };
const route = (p) => (direct ? { info: null, health: '/health', usage: '/v1/usage', generate: '/v1/generate', job: (id) => `/v1/jobs/${id}` } : { info: '', health: '/health', usage: '/usage', generate: '', job: (id) => `/jobs/${id}` })[p];

const short = (v) => JSON.stringify(v, (k, x) => (k === 'data' && typeof x === 'string' && x.length > 80 ? `<base64, ${Math.round((x.length * 3) / 4 / 1024)} kB>` : x), 2);
let failed = 0;
async function call(name, path, { method = 'GET', body, expect = [200] } = {}) {
  const t0 = Date.now();
  const payload = body ? JSON.stringify(body) : undefined;
  let r;
  try {
    r = await fetch(`${base}${path}`, { method, headers: { ...auth, ...(payload ? { 'content-type': 'application/json' } : {}) }, body: payload });
  } catch (e) {
    console.log(`✘ ${name}: cannot reach ${base} (${e.message})`);
    failed++;
    return null;
  }
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  const ok = expect.includes(r.status);
  if (!ok) failed++;
  console.log(`${ok ? '✔' : '✘'} ${name}: ${method} ${path || '/'} → ${r.status} in ${Date.now() - t0} ms${r.headers.get('retry-after') ? ` (Retry-After ${r.headers.get('retry-after')})` : ''}`);
  if (verbose || !ok) console.log(short(json ?? text).split('\n').map((l) => `    ${l}`).join('\n'));
  return { status: r.status, json };
}

/** POST, then poll a 202 until the answer is ready (at most 10 minutes). */
async function generate(name, body) {
  let res = await call(name, route('generate'), { method: 'POST', body, expect: [200, 202] });
  const end = Date.now() + 10 * 60_000;
  while (res?.status === 202 && res.json?.job_id && Date.now() < end) {
    await new Promise((ok) => setTimeout(ok, 4000));
    res = await call(`${name} (poll)`, route('job')(res.json.job_id), { expect: [200, 202] });
  }
  if (res?.status === 200) {
    const o = res.json.output || {};
    console.log(`    status ${res.json.status} · tier ${res.json.tier} · credits ${res.json.usage?.credits ?? '?'}${o.text ? ` · text: "${String(o.text).slice(0, 90)}"` : ''}${['image', 'audio', 'video'].filter((k) => o[k]).map((k) => ` · ${k} ${o[k].mime_type}`).join('')}`);
    if (res.json.status === 'failed') failed++;
  }
  return res;
}

console.log(`Omnistack REST API test: ${direct ? 'straight to the Kaggle server' : `through the Omni API at ${API}`}${URL_ ? '' : ' (using the server\'s own Omnistack settings)'}`);
if (!direct) {
  const info = await call('info', route('info'));
  if (info?.json) console.log(`    connected: url ${info.json.connected?.url}, key ${info.json.connected?.key}, from ${info.json.connected?.from}`);
}
await call('health', route('health'));
await call('usage', route('usage'));
await generate('text', { text: 'In one short sentence, what can you do?', outputs: ['text'], tier: 'auto', max_tokens: 120, ...(direct ? { media: 'base64' } : {}) });
if (media) await generate('text + picture + speech', { text: 'Draw a red rocket at sunset and say one line about it', outputs: ['text', 'image', 'audio'], tier: 'auto', max_tokens: 120, ...(direct ? { media: 'base64' } : {}) });
// the error answers are part of the contract too
await call('no text and no files → 400', route('generate'), { method: 'POST', body: { outputs: ['text'] }, expect: [400] });
if (!direct) await call('a job id that is not one → 400', route('job')('not-a-job'), { expect: [400] });

console.log(failed ? `\n${failed} check(s) failed.` : '\nAll checks passed.');
process.exitCode = failed ? 1 : 0; // (not process.exit: open sockets may still be closing)
