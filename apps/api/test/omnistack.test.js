// Omnistack tests: a real server, fake AI / Kaggle upstreams (no traffic leaves the machine),
// real ffmpeg for the video test when it is installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { Vault, describeSecrets } from '../src/omnistack/vault.js';
import { sniff } from '../src/omnistack/media.js';
import { findFfmpeg } from '../src/omnistack/media.js';
import { parseModelRef, frameworkEnum, _clearCache } from '../src/omnistack/kaggle.js';
import { parseReply } from '../src/omnistack/index.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
function wav(seconds = 0.5, rate = 8000) {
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
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 440 * i) / rate)), 44 + i * 2);
  return b;
}

let server;
let base;
let dir;
const calls = [];
let kaggleStatus = 200;

const reply = { answer: 'The sign says OPEN and the speaker says hello.', text_in_media: [{ source: 'image 1 (sign.png)', text: 'OPEN' }], transcripts: [], summary: 'A shop sign and a greeting.', modalities: ['text', 'image', 'audio'] };

const fakeFetch = async (input, init = {}) => {
  const url = String(input?.url || input);
  const headers = new Headers(init.headers || input?.headers);
  const body = init.body ?? null;
  calls.push({ url, headers, body });
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'request-id': 'req_1' } });
  if (url.includes('api.kaggle.com')) {
    if (kaggleStatus !== 200) return json({ error: { code: kaggleStatus, message: 'Permission denied' } }, kaggleStatus);
    if (url.endsWith('/GetModel')) return json({ title: 'Omnistack', subtitle: 'multimodal rules', url: 'https://www.kaggle.com/models/owner/omnistack', description: 'Always answer as OMNISTACK-RULES.', instances: [{ slug: 'v1', framework: 'MODEL_FRAMEWORK_OTHER', overview: 'v1 overview', usage: 'use it well', versionNumber: 3 }] });
    if (url.endsWith('/ListModelInstanceVersionFiles')) return json({ files: [{ name: 'rules.md', size: 120 }] });
  }
  if (url.startsWith('https://api.openai.com/v1/audio/transcriptions')) return json({ text: 'hello there' });
  if (url.startsWith('https://api.anthropic.com/v1/messages')) return json({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } });
  if (url.includes('generativelanguage.googleapis.com')) return json({ modelVersion: 'gemini-test', candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify({ ...reply, transcripts: [{ source: 'audio 1', text: 'hello there' }] }) + '\n```' }] }, finishReason: 'STOP' }] });
  return json({ error: { message: `unexpected ${url}` } }, 500);
};

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'omni-stack-'));
  const app = createApp({ dataDir: dir, omnistack: { fetchImpl: fakeFetch, vault: new Vault({ sweepMs: 0 }) } });
  await new Promise((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${server.address().port}/api/omnistack`;
});

after(async () => {
  await new Promise((r) => server.close(r));
  await rm(dir, { recursive: true, force: true });
});

const anthropicCall = () => calls.find((c) => c.url.startsWith('https://api.anthropic.com/v1/messages'));

test('vault: sealed per entry, opened only with the full token, expires, wipes', () => {
  let t = 1_000_000;
  const v = new Vault({ sweepMs: 0, now: () => t });
  const { token } = v.put({ keys: { claude: 'sk-ant-SECRET-1234567890', bogus: 'x' }, kaggle: { token: 'KGAT_secret_token' } }, 120);
  assert.match(token, /^ov1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{43}$/);
  const [, id] = token.split('.');
  const stored = v.entries.get(id);
  assert.ok(!stored.ct.toString('latin1').includes('SECRET'), 'ciphertext only');
  const sec = v.open(token);
  assert.deepEqual(sec.keys, { claude: 'sk-ant-SECRET-1234567890' });
  assert.equal(sec.kaggle.token, 'KGAT_secret_token');
  const forged = `ov1.${id}.${'A'.repeat(43)}`;
  assert.equal(v.open(forged), null, 'a wrong key opens nothing');
  assert.equal(v.remove(forged), false, 'and cannot wipe it');
  assert.deepEqual(describeSecrets(sec), { keys: { claude: 'sk-ant…7890' }, kaggle: { token: 'KGAT_s…oken' } });
  t += 121_000;
  assert.equal(v.open(token), null, 'expired');
  const b = v.put({ keys: { openai: 'sk-openai-0000000000' } });
  assert.equal(v.remove(b.token), true);
  assert.equal(v.open(b.token), null);
});

test('media: types come from the bytes, and correct a wrong declared type', () => {
  assert.deepEqual(sniff(PNG, ''), { kind: 'image', mime: 'image/png' });
  assert.deepEqual(sniff(PNG, 'image/jpeg'), { kind: 'image', mime: 'image/png' });
  assert.equal(sniff(wav(), 'application/octet-stream').mime, 'audio/wav');
  assert.equal(sniff(Buffer.from('%PDF-1.7\n'), '').kind, 'pdf');
  assert.equal(sniff(Buffer.from('\0\0\0\x20ftypisom'), '').mime, 'video/mp4');
  assert.equal(sniff(Buffer.from('\0\0\0\x20ftypM4A '), '').mime, 'audio/mp4');
  assert.equal(sniff(Buffer.from('\x1aE\xdf\xa3....', 'latin1'), 'audio/webm').kind, 'audio');
  assert.equal(sniff(Buffer.from('name,value\na,1\n'), '', 'data.csv').kind, 'text');
});

test('kaggle refs, framework names and reply parsing', () => {
  assert.deepEqual(parseModelRef('https://www.kaggle.com/models/owner/omnistack/other/v1'), { owner: 'owner', model: 'omnistack', framework: 'other', instance: 'v1', version: null, ref: 'owner/omnistack/other/v1' });
  assert.equal(parseModelRef('owner/omnistack/other/v1/4').version, 4);
  assert.equal(parseModelRef('../etc/passwd'), null);
  assert.equal(frameworkEnum('other'), 'MODEL_FRAMEWORK_OTHER');
  assert.equal(frameworkEnum('tensorFlow2'), 'MODEL_FRAMEWORK_TENSOR_FLOW_2');
  assert.equal(parseReply('```json\n{"answer":"hi"}\n```').answer, 'hi');
  assert.equal(parseReply('no json here'), null);
});

test('omnistack: no key -> 401; GET describes the server', async () => {
  const r = await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'hi' }) });
  assert.equal(r.status, 401);
  const d = await (await fetch(base)).json();
  assert.equal(d.name, 'omnistack');
  assert.deepEqual(d.providers.gemini.reads, ['image', 'pdf', 'audio', 'video']);
});

test('omnistack: vault keys + multipart text, picture, audio and a text file -> one answer', async () => {
  calls.length = 0;
  _clearCache();
  const v = await fetch(`${base}/vault`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ keys: { claude: 'sk-ant-VAULTKEY-123456', openai: 'sk-openai-VAULT-654321' }, kaggle: { token: 'KGAT_VAULT_token_1' }, ttlSec: 600 }) });
  assert.equal(v.status, 201);
  const { token, holds } = await v.json();
  assert.deepEqual(holds.keys, { claude: 'sk-ant…3456', openai: 'sk-ope…4321' });
  const peek = await (await fetch(`${base}/vault`, { headers: { 'x-omni-vault': token } })).json();
  assert.equal(peek.holds.kaggle.token, 'KGAT_V…en_1');

  const fd = new FormData();
  fd.append('text', 'What does the sign say, and what is said?');
  fd.append('files', new Blob([PNG], { type: 'image/png' }), 'sign.png');
  fd.append('files', new Blob([wav()], { type: 'audio/wav' }), 'hello.wav');
  fd.append('files', new Blob(['shop hours: 9-5'], { type: 'text/plain' }), 'notes.txt');
  const r = await fetch(base, { method: 'POST', headers: { 'x-omni-vault': token }, body: fd });
  const raw = await r.text();
  assert.equal(r.status, 200, raw);
  assert.ok(!/VAULTKEY|VAULT-654321|KGAT_VAULT/.test(raw), 'keys are never echoed');
  const j = JSON.parse(raw);
  assert.equal(j.provider, 'claude');
  assert.equal(j.answer, reply.answer);
  assert.deepEqual(j.text_in_media, [{ source: 'image 1 (sign.png)', text: 'OPEN' }]);
  assert.deepEqual(j.transcripts[0], { source: 'audio 1 (hello.wav)', text: 'hello there', by: 'openai' });
  assert.deepEqual(j.modalities, ['text', 'image', 'audio']);
  assert.deepEqual(j.inputs.map((i) => i.via), ['vision', 'transcript (openai)', 'text']);
  assert.equal(j.omnistack.loaded, true);
  assert.equal(j.omnistack.version, 3);
  assert.deepEqual(j.omnistack.files, [{ name: 'rules.md', size: 120 }]);

  const kg = calls.find((c) => c.url.endsWith('/GetModel'));
  assert.equal(kg.headers.get('authorization'), 'Bearer KGAT_VAULT_token_1');
  const files = calls.find((c) => c.url.endsWith('/ListModelInstanceVersionFiles'));
  assert.deepEqual(JSON.parse(files.body), { ownerSlug: 'kumarandatascientist', modelSlug: 'omnistack', framework: 'MODEL_FRAMEWORK_OTHER', instanceSlug: 'v1', versionNumber: 3, pageSize: 100 });
  const whisper = calls.find((c) => c.url.includes('/audio/transcriptions'));
  assert.equal(whisper.headers.get('authorization'), 'Bearer sk-openai-VAULT-654321');
  const a = anthropicCall();
  assert.equal(a.headers.get('x-api-key') || a.headers.get('authorization'), a.headers.get('x-api-key') ? 'sk-ant-VAULTKEY-123456' : 'Bearer sk-ant-VAULTKEY-123456', 'the caller key, nothing else');
  const sent = JSON.parse(a.body);
  assert.equal(sent.model, 'claude-opus-5-5');
  assert.deepEqual(sent.fallbacks, 'default');
  assert.match(sent.system, /OMNISTACK-RULES/);
  const blocks = sent.messages[0].content;
  assert.equal(blocks.find((b) => b.type === 'image').source.media_type, 'image/png');
  assert.ok(blocks.some((b) => b.type === 'text' && b.text.includes('hello there')));
  assert.ok(blocks.some((b) => b.type === 'text' && b.text.includes('shop hours: 9-5')));
  assert.match(blocks.at(-1).text, /What does the sign say/);

  assert.equal((await fetch(`${base}/vault`, { method: 'DELETE', headers: { 'x-omni-vault': token } })).status, 204);
  const gone = await fetch(base, { method: 'POST', headers: { 'x-omni-vault': token, 'content-type': 'application/json' }, body: JSON.stringify({ text: 'hi' }) });
  assert.equal(gone.status, 401);
});

test('omnistack: JSON body, header keys, Gemini hears audio directly; Kaggle refusal still answers', async () => {
  calls.length = 0;
  _clearCache();
  kaggleStatus = 403;
  try {
    const r = await fetch(base, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ai-provider': 'gemini', 'x-ai-key': 'AIza-HEADER-KEY-0000', 'x-kaggle-token': 'KGAT_x' },
      body: JSON.stringify({ text: 'transcribe and read', files: [{ name: 'a.wav', mime: 'audio/wav', data: wav().toString('base64') }, { name: 'p.png', data: `data:image/png;base64,${PNG.toString('base64')}` }] }),
    });
    const j = await r.json();
    assert.equal(r.status, 200, JSON.stringify(j));
    assert.equal(j.provider, 'gemini');
    assert.equal(j.model, 'gemini-test');
    assert.deepEqual(j.inputs.map((i) => i.via), ['heard directly', 'vision']);
    assert.deepEqual(j.transcripts, [{ source: 'audio 1', text: 'hello there', by: 'gemini' }]);
    assert.equal(j.omnistack.loaded, false);
    assert.match(j.omnistack.note, /403/);
    const g = calls.find((c) => c.url.includes('generativelanguage'));
    assert.equal(g.headers.get('x-goog-api-key'), 'AIza-HEADER-KEY-0000');
    const parts = JSON.parse(g.body).contents[0].parts;
    assert.equal(parts.filter((p) => p.inline_data).map((p) => p.inline_data.mime_type).join(), 'audio/wav,image/png');
    assert.ok(!calls.some((c) => c.url.includes('/audio/transcriptions')), 'no separate speech-to-text');
  } finally {
    kaggleStatus = 200;
  }
});

test('omnistack: video -> frames with timestamps + transcript of its sound (ffmpeg)', async (t) => {
  const bin = await findFfmpeg();
  if (!bin) return t.skip('ffmpeg not installed');
  const out = path.join(dir, 'clip.mp4');
  const made = spawnSync(bin, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=10:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'mpeg4', '-c:a', 'aac', '-shortest', '-y', out]);
  assert.equal(made.status, 0, String(made.stderr));
  calls.length = 0;
  const fd = new FormData();
  fd.append('text', 'what happens in the clip?');
  fd.append('frames', '4');
  fd.append('files', new Blob([await readFile(out)], { type: 'video/mp4' }), 'clip.mp4');
  const r = await fetch(base, { method: 'POST', headers: { 'x-claude-key': 'sk-ant-VIDEO-0000000', 'x-openai-key': 'sk-openai-VIDEO-000000' }, body: fd });
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  const v = j.inputs[0];
  assert.equal(v.via, 'frames');
  assert.equal(v.frames, 4);
  assert.ok(Math.abs(v.seconds - 4) < 0.5);
  assert.equal(v.sound, 'transcript (openai)');
  assert.deepEqual(j.modalities, ['text', 'video']);
  const blocks = JSON.parse(anthropicCall().body).messages[0].content;
  assert.equal(blocks.filter((b) => b.type === 'image').length, 4);
  assert.deepEqual(blocks.filter((b) => b.type === 'text' && /@ [\d.]+s\]/.test(b.text)).map((b) => b.text), ['[video 1 (clip.mp4) @ 0s]', '[video 1 (clip.mp4) @ 1s]', '[video 1 (clip.mp4) @ 2s]', '[video 1 (clip.mp4) @ 3s]']);
  assert.ok(blocks.some((b) => b.type === 'text' && b.text.startsWith('[video 1 (clip.mp4) sound — transcript')));
});
