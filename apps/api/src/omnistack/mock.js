/**
 * A stand-in for the owner's Omnistack REST API (same routes, same JSON, same Bearer keys), for
 * tests and for trying the app without a running Kaggle notebook. It does not think: text answers
 * say what was asked, a voice-to-action prompt gets plain command lines, an agent prompt can get a
 * CALL line, and media are tiny real files (a PNG, a WAV, a few bytes of MP4).
 *
 *   node apps/api/src/omnistack/mock.js [--port 8790] [--key omni_test]
 *   then: OMNISTACK_URL=http://localhost:8790 OMNISTACK_KEY=omni_test npm start
 *
 * "[slow]" in the text makes the job queue once (202), as a busy GPU would.
 */
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';

/** A real PNG, made here: a dusk sky with a sun and the sea (a stand-in picture, 320 x 200). */
function makePng(w = 320, h = 200) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0; // filter: none
    for (let x = 0; x < w; x++) {
      const t = y / h;
      let r = 20 + 200 * t, g = 30 + 90 * t, b = 90 + 60 * (1 - t);
      const d = Math.hypot(x - w * 0.68, y - h * 0.5);
      if (d < h * 0.16) [r, g, b] = [255, 214, 120];
      if (y > h * 0.62) [r, g, b] = [10 + 20 * t, 40 + 40 * t, 90 + 50 * t];
      const i = y * (w * 3 + 1) + 1 + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const v of buf) c = crcTable[(c ^ v) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PNG = makePng();

function wav(seconds = 0.4, rate = 16000) {
  const n = Math.round(seconds * rate);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 440) * 3000), 44 + i * 2);
  return b;
}
const MP4 = Buffer.from('000000186674797069736f6d0000020069736f6d69736f32', 'hex');

/** What the mock "says" for a request. */
export function mockReply(text) {
  const t = String(text || '');
  const sentence = /^Sentence: "([\s\S]*?)"\s*$/m.exec(t)?.[1];
  if (sentence !== undefined) {
    // voice to action: one command per line
    const s = sentence.toLowerCase();
    const out = [];
    const todo = /(?:remind me to|remember to|don't forget to|i need to) ([^,.]+)/.exec(s);
    if (todo) out.push(`add task ${todo[1].trim()}`);
    if (/\b(jot|write down|note)\b/.test(s)) out.push(`take a note ${s.replace(/^.*?\b(?:jot down|write down|note)\b\s*(?:that\s*)?/, '').trim() || 'note'}`);
    if (/\bpost-?it|yellow note\b/.test(s)) out.push('new sticky note');
    return out.length ? out.join('\n') : 'NONE';
  }
  if (/\[Tools\]/.test(t) && !/\[Tool results\]/.test(t)) {
    const want = /make a sticky note saying (.+?)(?:\n|$)/i.exec(t);
    if (want) return `I'll put that on a sticky note.\nCALL add_sticky_note {"text": ${JSON.stringify(want[1].trim())}}`;
  }
  if (/\[Tool results\]/.test(t)) return 'Done: the sticky note is on your board.';
  const req = (/\[Request\]\n([\s\S]*)$/.exec(t)?.[1] || t).trim().split('\n').pop().slice(0, 200);
  return `Omnistack (mock) heard: "${req}"`;
}

export function createMockOmnistack({ key = 'omni_test', admin = 'admin_test_key_123456' } = {}) {
  const jobs = new Map();
  const minted = new Map(); // keys made through POST /v1/admin/keys
  const calls = [];
  const usage = { minute: 0, today: 0, credits: 0 };
  const PRICE = { text: 1, audio: 2, image: 5, video: 20 };

  const answer = (body, id) => {
    const outputs = (body.outputs || ['text']).filter((o) => PRICE[o]);
    const reply = mockReply(body.text);
    const out = {};
    const media = (data, mime, extra) => ({ mime_type: mime, ...(body.media === 'base64' ? { data: data.toString('base64') } : { url: `/v1/files/${id}/${mime.split('/')[0]}` }), ...extra });
    if (outputs.includes('text')) out.text = reply;
    if (outputs.includes('image')) out.image = media(PNG, 'image/png', { width: 320, height: 200, prompt: `picture of: ${reply.slice(0, 80)}`, text_in_image: body.image_text || null });
    if (outputs.includes('audio')) out.audio = media(wav(), 'audio/wav', { seconds: 0.4, transcript: reply });
    if (outputs.includes('video')) out.video = media(MP4, 'video/mp4', { seconds: 1, scenes: [{ text_in_video: reply.slice(0, 60) }] });
    const tier = body.tier === 'auto' || !body.tier ? 'light' : body.tier;
    return {
      job_id: id, status: 'completed', id: id.slice(0, 16), object: 'omnistack.response', version: 'mock', tier, hardware: 'mock',
      inputs: (body.files || []).map((f) => ({ name: f.name, type: 'file', description: `${Buffer.from(f.data || '', 'base64').length} bytes` })),
      output: out, errors: [], stack: { mode: body.mode || 'auto', models: ['mock'] },
      usage: { generated_tokens: reply.split(/\s+/).length, credits: outputs.reduce((n, o) => n + PRICE[o], 0) },
      seconds: { total: 0.01 },
    };
  };

  const handle = async (method, path, headers, raw) => {
    calls.push({ method, path });
    const json = (status, data, extra = {}) => ({ status, data, headers: extra });
    const bad = (status, code, message, extra) => json(status, { error: { code, message } }, extra);
    if (method === 'GET' && path === '/health') return json(200, { status: 'ok', queued: 0, tiers: ['light', 'medium'], loaded: 'light' });
    const auth = String(headers.authorization || '');
    if (!/^bearer\s+\S/i.test(auth)) return bad(401, 'unauthorized', "Send 'Authorization: Bearer <api key>'");
    const tok = auth.replace(/^bearer\s+/i, '').trim();
    if (path.startsWith('/v1/admin/')) {
      if (tok !== admin) return bad(403, 'forbidden', 'Admin key required');
      if (method === 'POST' && path === '/v1/admin/keys') {
        let name = 'key';
        try {
          name = JSON.parse(raw || '{}').name || name;
        } catch {}
        const k = `omni_${randomUUID().replace(/-/g, '')}`;
        minted.set(k, name);
        return json(201, { key: k, id: k.slice(5, 13), name, created_at: new Date().toISOString() });
      }
      return json(200, { keys: [...minted].map(([k, n]) => ({ id: k.slice(5, 13), name: n })) });
    }
    if (tok !== key && !minted.has(tok)) return bad(401, 'unauthorized', 'API key is unknown, expired or revoked');
    if (method === 'GET' && path === '/v1/usage') return json(200, { key: 'mock', requests_this_minute: { used: usage.minute, limit: 5 }, requests_today: { used: usage.today, limit: 100 }, credits_today: { used: usage.credits, limit: 200 }, tiers: ['light', 'medium'] });
    const jm = /^\/v1\/jobs\/([a-f0-9]+)$/.exec(path);
    if (method === 'GET' && jm) {
      const j = jobs.get(jm[1]);
      if (!j) return bad(404, 'not_found', 'No such job');
      if (!j.ready) {
        j.ready = true; // done by the next poll
        return json(202, { job_id: jm[1], status: 'running', poll: `/v1/jobs/${jm[1]}` }, { 'retry-after': '1' });
      }
      return json(200, j.result);
    }
    if (method === 'POST' && path === '/v1/generate') {
      if (!headers['content-length']) return bad(411, 'length_required', 'Send a Content-Length header');
      let body;
      try {
        body = JSON.parse(raw || '{}');
      } catch {
        return bad(422, 'invalid_request', 'body: not JSON');
      }
      if (!String(body.text || '').trim() && !(body.files || []).length) return bad(400, 'bad_request', 'Send text, at least one file, or both');
      usage.minute++;
      usage.today++;
      const id = randomUUID().replace(/-/g, '');
      const result = answer(body, id);
      usage.credits += result.usage.credits;
      if (/\[slow\]/.test(body.text || '')) {
        jobs.set(id, { ready: false, result });
        return json(202, { job_id: id, status: 'queued', poll: `/v1/jobs/${id}` }, { 'retry-after': '1' });
      }
      return json(200, result);
    }
    return bad(404, 'not_found', 'Not Found');
  };

  /** A fetch() for in-process tests: fetchImpl(url, init). */
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    const h = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    const r = await handle(init.method || 'GET', u.pathname, h, init.body);
    return new Response(JSON.stringify(r.data), { status: r.status, headers: { 'content-type': 'application/json', ...r.headers } });
  };

  /** A real HTTP server (for e2e and trying the app). */
  const listen = (port = 8790) =>
    new Promise((resolve) => {
      const srv = http.createServer((req, res) => {
        let raw = '';
        req.on('data', (d) => (raw += d));
        req.on('end', async () => {
          const r = await handle(req.method, new URL(req.url, 'http://x').pathname, req.headers, raw);
          res.writeHead(r.status, { 'content-type': 'application/json', ...r.headers });
          res.end(JSON.stringify(r.data));
        });
      });
      srv.listen(port, () => resolve(srv));
    });

  return { fetchImpl, listen, calls, key, admin };
}

// run directly: a mock server on a port
if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}`) {
  const arg = (n, d) => {
    const i = process.argv.indexOf(`--${n}`);
    return i > 0 ? process.argv[i + 1] : d;
  };
  const port = Number(arg('port', process.env.PORT || 8790));
  const m = createMockOmnistack({ key: arg('key', 'omni_test'), admin: arg('admin', 'admin_test_key_123456') });
  m.listen(port).then(() => console.log(`mock Omnistack on http://localhost:${port} (key ${m.key}, admin key ${m.admin})`));
}
