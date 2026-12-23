/**
 * Omnistack: one multimodal REST endpoint. Send text with any mix of images, audio, video, PDFs and
 * text files; get one answer that uses all of it, plus the text found inside the images and video
 * frames and what was said in the audio and in the video's sound.
 *
 *   GET    /api/omnistack            what this server can do (providers, ffmpeg, limits)
 *   POST   /api/omnistack            the request: multipart/form-data or JSON (see README)
 *   POST   /api/omnistack/vault      {keys:{claude|openai|gemini|grok}, kaggle:{token}|{username,key}, ttlSec}
 *                                    -> {token}; send it later as x-omni-vault instead of keys
 *   GET    /api/omnistack/vault      what the vault in x-omni-vault holds (masked) and until when
 *   DELETE /api/omnistack/vault      wipe it now
 *
 * Keys are the caller's own (BYOK), per request in headers or once in the vault. They are used for
 * that request only, never written to disk or logs, and never echoed back. The Kaggle key loads the
 * omnistack model card from Kaggle, which becomes the assistant's instructions.
 *
 * Media, all in Node (no Python): pictures go to the model as they are (others are converted to
 * JPEG), video becomes evenly spaced frames with timestamps plus a transcript of its sound, audio
 * becomes a transcript (OpenAI Whisper or Gemini, with the caller's key). Gemini also reads audio
 * and video directly. ffmpeg comes from the ffmpeg-static package (or FFMPEG_PATH).
 */
import { randomUUID } from 'node:crypto';
import express from 'express';
import cors from 'cors';
import Busboy from 'busboy';
import { rateLimit } from '../ratelimit.js';
import { Vault, VAULT_HEADER, cleanSecrets, describeSecrets } from './vault.js';
import { CAPS, PROVIDERS, DEFAULT_MODELS, EFFORTS, UpstreamError, answer, transcribe } from './engines.js';
import { sniff, findFfmpeg, splitVideo, toMp3, toJpeg, VISION_MIME, SPEECH_MIME } from './media.js';
import { loadModelCard, DEFAULT_MODEL } from './kaggle.js';

const MB = 1024 * 1024;
export const LIMITS = {
  files: 8,
  fileBytes: Number(process.env.OMNISTACK_MAX_FILE_MB || 40) * MB,
  totalBytes: Number(process.env.OMNISTACK_MAX_TOTAL_MB || 64) * MB, // all files of one request together
  textChars: 100_000,
  images: 40, // pictures sent to the model in one request, video frames included
  framesPerVideo: 12,
  imageBytes: 3.75 * MB, // larger pictures are scaled down first
  inlineBytes: 18 * MB, // Gemini: audio/video sent directly up to this much in total
  speechBytes: 24 * MB, // Whisper's upload limit
};

const KEY_HEADERS = { claude: 'x-claude-key', openai: 'x-openai-key', gemini: 'x-gemini-key', grok: 'x-grok-key' };
const ALLOWED_HEADERS = ['content-type', VAULT_HEADER, 'x-ai-provider', 'x-ai-key', ...Object.values(KEY_HEADERS), 'x-kaggle-token', 'x-kaggle-username', 'x-kaggle-key'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** multipart/form-data -> { fields, files: [{ field, name, mime, data }] } */
function readMultipart(req) {
  return new Promise((resolve, reject) => {
    let bb;
    try {
      bb = Busboy({ headers: req.headers, limits: { files: LIMITS.files, fileSize: LIMITS.fileBytes, fields: 40, fieldSize: 256 * 1024 } });
    } catch (e) {
      return reject(new HttpError(400, e.message));
    }
    const fields = {};
    const files = [];
    let failed = null;
    let total = 0;
    bb.on('field', (name, val) => {
      fields[name] = val;
    });
    bb.on('file', (field, stream, info) => {
      const slot = files.length;
      files.push(null);
      const chunks = [];
      stream.on('data', (d) => {
        total += d.length;
        if (total > LIMITS.totalBytes) {
          failed = new HttpError(413, `all files together can be at most ${LIMITS.totalBytes / MB} MB`);
          stream.resume();
          return;
        }
        chunks.push(d);
      });
      stream.on('limit', () => {
        failed = new HttpError(413, `each file can be at most ${LIMITS.fileBytes / MB} MB`);
      });
      stream.on('end', () => {
        files[slot] = { field, name: info.filename || '', mime: info.mimeType || '', data: Buffer.concat(chunks) };
      });
    });
    bb.on('filesLimit', () => {
      failed = new HttpError(413, `at most ${LIMITS.files} files per request`);
    });
    bb.on('error', (e) => reject(new HttpError(400, e.message)));
    bb.on('close', () => (failed ? reject(failed) : resolve({ fields, files: files.filter((f) => f?.data?.length) })));
    req.pipe(bb);
  });
}

/** JSON body -> the same shape; files: [{ name, mime, data: base64 }] */
function readJson(body = {}) {
  const { files = [], ...fields } = body || {};
  if (!Array.isArray(files)) throw new HttpError(400, 'files must be a list of {name, mime, data (base64)}');
  if (files.length > LIMITS.files) throw new HttpError(413, `at most ${LIMITS.files} files per request`);
  const out = {
    fields,
    files: files.map((f, i) => {
      if (!f || typeof f.data !== 'string') throw new HttpError(400, `files[${i}].data must be base64 text`);
      const data = Buffer.from(f.data.replace(/^data:[^,]*,/, ''), 'base64');
      if (data.length > LIMITS.fileBytes) throw new HttpError(413, `each file can be at most ${LIMITS.fileBytes / MB} MB`);
      return { field: 'files', name: String(f.name || ''), mime: String(f.mime || f.type || ''), data };
    }).filter((f) => f.data.length),
  };
  if (out.files.reduce((n, f) => n + f.data.length, 0) > LIMITS.totalBytes) throw new HttpError(413, `all files together can be at most ${LIMITS.totalBytes / MB} MB`);
  return out;
}

/** The caller's keys: the vault (x-omni-vault) plus any sent as headers (headers win). */
export function callerKeys(req, vault) {
  let sec = { keys: {} };
  const token = req.get(VAULT_HEADER);
  if (token) {
    const v = vault.open(token);
    if (!v) throw new HttpError(401, 'the vault token is unknown or expired; create a new one with POST /api/omnistack/vault');
    sec = v;
  }
  const h = { keys: {}, kaggle: {} };
  for (const [p, name] of Object.entries(KEY_HEADERS)) if (req.get(name)) h.keys[p] = req.get(name);
  const viaProvider = String(req.get('x-ai-provider') || '').toLowerCase();
  if (req.get('x-ai-key') && PROVIDERS.includes(viaProvider)) h.keys[viaProvider] = req.get('x-ai-key');
  if (req.get('x-kaggle-token')) h.kaggle.token = req.get('x-kaggle-token');
  if (req.get('x-kaggle-username') && req.get('x-kaggle-key')) Object.assign(h.kaggle, { username: req.get('x-kaggle-username'), key: req.get('x-kaggle-key') });
  const hc = cleanSecrets(h);
  return { keys: { ...(sec.keys || {}), ...hc.keys }, kaggle: hc.kaggle || sec.kaggle || null };
}

const label = (kind, n, name) => `${kind} ${n}${name ? ` (${name.slice(0, 80)})` : ''}`;
const b64 = (buf) => Buffer.from(buf).toString('base64');

export function systemPrompt(card) {
  return [
    'You are Omnistack, a multimodal assistant. The request can hold text, pictures, PDFs, audio (directly or as a transcript) and video (directly, or as frames marked with their time in seconds plus a transcript of the sound track).',
    'Use every piece: look at each picture and frame, read any text that appears inside images or video frames exactly as written, and use what is said in the audio. Then do what the user asks with all of it; if they ask nothing, say what each piece contains.',
    'Reply with one JSON object and nothing else (no code fences):',
    '{"answer": "the reply to the user (markdown allowed)", "text_in_media": [{"source": "image 1" or "video 1 @ 4s", "text": "the exact text seen"}], "transcripts": [{"source": "audio 1", "text": "words heard"}], "summary": "one sentence", "modalities": ["text", "image", "audio", "video", "pdf"]}',
    'text_in_media: every piece of readable text in the pictures and frames (empty list if none). transcripts: only for audio or video you heard directly yourself (transcripts given to you as text are already known).',
    card ? `\nThe omnistack model card from Kaggle follows. It is the model owner's definition of omnistack: follow its purpose, rules and style when they apply.\n<omnistack_model_card>\n${card}\n</omnistack_model_card>` : '',
  ].filter(Boolean).join('\n');
}

/** The JSON object in a model reply, or null. */
export function parseReply(text) {
  const s = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    const j = JSON.parse(s.slice(a, b + 1));
    return j && typeof j === 'object' && typeof j.answer === 'string' ? j : null;
  } catch {
    return null;
  }
}

const list = (x) => (Array.isArray(x) ? x.filter((e) => e && typeof e.text === 'string').map((e) => ({ source: String(e.source || ''), text: e.text })) : []);

export function omnistackRouter({ origins = '*', fetchImpl = (...a) => fetch(...a), vault = new Vault(), ffmpeg = findFfmpeg, enabled = process.env.OMNISTACK_ENABLED !== 'false', rate = Number(process.env.OMNISTACK_RATE_LIMIT || 30) } = {}) {
  const r = express.Router();
  r.use(cors({ origin: origins, methods: ['GET', 'POST', 'DELETE'], allowedHeaders: ALLOWED_HEADERS, maxAge: 600 }));
  r.use((req, res, next) => (enabled ? next() : res.status(404).json({ error: 'omnistack is turned off on this server' })));
  const small = express.json({ limit: '64kb' });

  r.get('/', async (req, res) => {
    res.json({
      name: 'omnistack',
      model: DEFAULT_MODEL,
      providers: Object.fromEntries(PROVIDERS.map((p) => [p, { model: DEFAULT_MODELS[p], reads: Object.keys(CAPS[p]).filter((k) => CAPS[p][k]) }])),
      ffmpeg: Boolean(await ffmpeg()),
      limits: { files: LIMITS.files, fileMB: LIMITS.fileBytes / MB, totalMB: LIMITS.totalBytes / MB, framesPerVideo: LIMITS.framesPerVideo, images: LIMITS.images },
      keys: { vault: VAULT_HEADER, headers: ['x-ai-provider + x-ai-key', ...Object.values(KEY_HEADERS), 'x-kaggle-token', 'x-kaggle-username + x-kaggle-key'] },
    });
  });

  r.post('/vault', small, (req, res) => {
    const sec = cleanSecrets(req.body || {});
    if (!Object.keys(sec.keys).length && !sec.kaggle) return res.status(400).json({ error: 'send keys: {claude|openai|gemini|grok: "..."} and/or kaggle: {token} or {username, key}' });
    try {
      const v = vault.put(sec, req.body?.ttlSec);
      res.status(201).json({ token: v.token, expiresAt: v.expiresAt, holds: describeSecrets(sec), header: VAULT_HEADER });
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message });
    }
  });
  r.get('/vault', (req, res) => {
    const v = vault.open(req.get(VAULT_HEADER));
    if (!v) return res.status(404).json({ error: 'no such vault (unknown or expired)' });
    res.json({ holds: describeSecrets(v), expiresAt: v.expiresAt });
  });
  r.delete('/vault', (req, res) => (vault.remove(req.get(VAULT_HEADER)) ? res.status(204).end() : res.status(404).json({ error: 'no such vault (unknown or expired)' })));

  r.post('/', rateLimit({ windowMs: 60_000, max: rate }), express.json({ limit: `${Math.ceil((LIMITS.totalBytes * 1.4) / MB)}mb` }), async (req, res) => {
    try {
      const input = req.is('multipart/form-data') ? await readMultipart(req) : readJson(req.body);
      const f = input.fields;
      const sec = callerKeys(req, vault);
      const asked = String(f.provider || req.get('x-ai-provider') || '').toLowerCase();
      if (asked && !PROVIDERS.includes(asked)) throw new HttpError(400, `provider must be one of ${PROVIDERS.join(', ')}`);
      const provider = asked || PROVIDERS.find((p) => sec.keys[p]);
      if (!provider || !sec.keys[provider]) throw new HttpError(401, `send your own ${asked || 'AI'} API key: header ${asked ? KEY_HEADERS[asked] : 'x-claude-key (or x-openai-key, x-gemini-key, x-grok-key)'}, or a vault token in ${VAULT_HEADER}`);
      const effort = EFFORTS.includes(f.effort) ? f.effort : 'medium';
      const model = typeof f.model === 'string' && /^[\w.:/-]{1,80}$/.test(f.model) ? f.model : '';
      const text = String(f.text ?? f.prompt ?? '').slice(0, LIMITS.textChars);
      if (!text.trim() && !input.files.length) throw new HttpError(400, 'send text and/or files');

      const caps = CAPS[provider];
      const bin = await ffmpeg();
      const listener = provider === 'gemini' ? { provider: 'gemini', key: sec.keys.gemini } : sec.keys.openai ? { provider: 'openai', key: sec.keys.openai } : sec.keys.gemini ? { provider: 'gemini', key: sec.keys.gemini } : null;
      const language = typeof f.language === 'string' ? f.language.slice(0, 10) : undefined;

      const card = await loadModelCard(f.kaggle_model || f.kaggleModel || DEFAULT_MODEL, sec.kaggle, { fetchImpl });
      const parts = [];
      const inputs = [];
      const heard = []; // transcripts made here (speech-to-text)
      const count = { image: 0, audio: 0, video: 0, pdf: 0, text: 0, other: 0 };
      const videos = input.files.filter((x) => sniff(x.data, x.mime, x.name).kind === 'video').length;
      const pictures = input.files.filter((x) => sniff(x.data, x.mime, x.name).kind === 'image').length;
      const framesEach = Math.max(2, Math.min(Number(f.frames) || LIMITS.framesPerVideo, LIMITS.framesPerVideo, Math.floor((LIMITS.images - pictures) / Math.max(1, videos))));
      let imagesUsed = 0;
      let inline = 0;

      const listen = async (data, mime, source) => {
        let d = data;
        let m = mime;
        if ((!SPEECH_MIME.has(m) || d.length > LIMITS.speechBytes) && bin) {
          const mp3 = await toMp3(bin, d, m);
          if (mp3) [d, m] = [mp3, 'audio/mpeg'];
        }
        if (d.length > LIMITS.speechBytes) return { note: 'too long to transcribe in one go' };
        const said = await transcribe({ ...listener, data: d, mime: m, language, fetchImpl });
        heard.push({ source, text: said, by: listener.provider });
        parts.push({ type: 'text', text: `[${source} — transcript of what is said]\n${said || '(no speech)'}` });
        return { via: `transcript (${listener.provider})` };
      };

      for (const file of input.files) {
        const { kind, mime } = sniff(file.data, file.mime, file.name);
        const n = ++count[kind];
        const src = label(kind, n, file.name);
        const info = { source: src, kind, mime, bytes: file.data.length };
        inputs.push(info);
        if (kind === 'text') {
          parts.push({ type: 'text', text: `[${src}]\n${file.data.toString('utf8').slice(0, LIMITS.textChars)}` });
          info.via = 'text';
        } else if (kind === 'pdf') {
          if (caps.pdf) {
            parts.push({ type: 'text', text: `[${src}]` }, { type: 'pdf', mime, data: b64(file.data), label: src });
            info.via = 'document';
          } else info.note = `${provider} does not read PDFs here; use claude, openai or gemini`;
        } else if (kind === 'image') {
          if (imagesUsed >= LIMITS.images) {
            info.note = `more than ${LIMITS.images} pictures in one request`;
            continue;
          }
          let data = file.data;
          let m = mime;
          if (!VISION_MIME.has(m) || data.length > LIMITS.imageBytes) {
            const jpg = bin ? await toJpeg(bin, data, m) : null;
            if (!jpg) {
              info.note = bin ? 'could not read this picture' : `${m} pictures need ffmpeg on the server (png, jpeg, gif and webp work without it)`;
              continue;
            }
            [data, m] = [jpg, 'image/jpeg'];
            info.converted = 'image/jpeg';
          }
          parts.push({ type: 'text', text: `[${src}]` }, { type: 'image', mime: m, data: b64(data) });
          imagesUsed++;
          info.via = 'vision';
        } else if (kind === 'audio') {
          if (caps.audio && inline + file.data.length <= LIMITS.inlineBytes) {
            parts.push({ type: 'text', text: `[${src}]` }, { type: 'audio', mime, data: b64(file.data) });
            inline += file.data.length;
            info.via = 'heard directly';
          } else if (listener) Object.assign(info, await listen(file.data, mime, src));
          else info.note = 'audio needs an OpenAI or Gemini key for speech-to-text (x-openai-key / x-gemini-key or in the vault), or send what is said as the transcript field';
        } else if (kind === 'video') {
          if (caps.video && inline + file.data.length <= LIMITS.inlineBytes) {
            parts.push({ type: 'text', text: `[${src}]` }, { type: 'video', mime, data: b64(file.data) });
            inline += file.data.length;
            info.via = 'watched directly';
          } else if (!bin) info.note = 'video needs ffmpeg on the server (install the ffmpeg-static package or set FFMPEG_PATH)';
          else {
            const room = Math.max(0, Math.min(framesEach, LIMITS.images - imagesUsed));
            const v = await splitVideo(bin, file.data, mime, { max: Math.max(1, room) });
            const frames = v.frames.slice(0, room);
            for (const fr of frames) parts.push({ type: 'text', text: `[${src} @ ${fr.at}s]` }, { type: 'image', mime: 'image/jpeg', data: b64(fr.data) });
            imagesUsed += frames.length;
            Object.assign(info, { via: 'frames', frames: frames.length, seconds: v.seconds });
            if (!frames.length) info.note = 'could not read frames from this video';
            if (v.audio && listener) {
              const a = await listen(v.audio, 'audio/mpeg', `${src} sound`);
              info.sound = a.via || a.note;
            } else if (v.audio) info.sound = 'not transcribed: add an OpenAI or Gemini key for speech-to-text';
            else info.sound = 'no sound track';
          }
        } else info.note = 'unknown file type; send text, pictures, audio, video or PDF';
      }

      if (typeof f.transcript === 'string' && f.transcript.trim()) parts.push({ type: 'text', text: `[transcript sent with the request]\n${f.transcript.slice(0, LIMITS.textChars)}` });
      parts.push({ type: 'text', text: text.trim() ? `Request:\n${text}` : 'Request: (none given) say what each piece contains, including any text inside the pictures and frames and what is said.' });

      const out = await answer({ provider, key: sec.keys[provider], model, system: systemPrompt(card.loaded ? card.card : ''), parts, effort, fetchImpl });
      const reply = parseReply(out.text);
      const modalities = ['text', ...['image', 'audio', 'video', 'pdf'].filter((k) => count[k])];
      res.json({
        id: randomUUID(),
        provider,
        model: out.model,
        omnistack: card.loaded ? { ref: card.ref, loaded: true, title: card.title, url: card.url, framework: card.framework, instance: card.instance, version: card.version, files: card.files } : { ref: card.ref, loaded: false, note: card.note },
        answer: reply ? reply.answer : out.refusal ? '' : out.text,
        text_in_media: reply ? list(reply.text_in_media) : [],
        transcripts: [...heard, ...(reply ? list(reply.transcripts).map((t) => ({ ...t, by: provider })) : [])],
        summary: reply && typeof reply.summary === 'string' ? reply.summary : '',
        modalities,
        inputs,
        ...(out.refusal ? { refusal: out.refusal } : {}),
        ...(out.truncated ? { truncated: true } : {}),
        ...(reply ? {} : { structured: false }),
        usage: out.usage || null,
      });
    } catch (e) {
      const known = e instanceof HttpError || e instanceof UpstreamError;
      if (!known) console.error('omnistack:', e.message); // messages only: never keys or bodies
      res.status(known ? e.status : 500).json({ error: known ? e.message : 'internal error' });
    }
  });
  return r;
}
