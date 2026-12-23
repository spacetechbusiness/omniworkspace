/**
 * The AI providers behind Omnistack, called with the caller's own key (BYOK) for each request.
 *
 *   answer({ provider, key, model, system, parts, effort })  -> { text, model, usage, refusal? }
 *   transcribe({ provider, key, data, mime })                  -> transcript text
 *
 * parts: [{ type: 'text', text } | { type: 'image'|'pdf'|'audio'|'video', mime, data: base64, label }]
 * CAPS says which part types each provider reads directly; the router turns the rest into text
 * and pictures first (video frames, transcripts).
 *
 * Claude goes through the official @anthropic-ai/sdk; OpenAI and xAI Grok use Chat Completions;
 * Gemini uses generateContent.
 */
import Anthropic from '@anthropic-ai/sdk';

export const CAPS = {
  claude: { image: true, pdf: true, audio: false, video: false },
  openai: { image: true, pdf: true, audio: false, video: false },
  grok: { image: true, pdf: false, audio: false, video: false },
  gemini: { image: true, pdf: true, audio: true, video: true },
};
export const PROVIDERS = Object.keys(CAPS);

export const DEFAULT_MODELS = {
  claude: process.env.OMNISTACK_CLAUDE_MODEL || 'claude-opus-5-5',
  openai: process.env.OMNISTACK_OPENAI_MODEL || 'gpt-4o',
  grok: process.env.OMNISTACK_GROK_MODEL || 'grok-4',
  gemini: process.env.OMNISTACK_GEMINI_MODEL || 'gemini-2.5-flash',
};
const TRANSCRIBE_MODEL = process.env.OMNISTACK_TRANSCRIBE_MODEL || 'whisper-1';
const BASE = { openai: 'https://api.openai.com/v1', grok: 'https://api.x.ai/v1', gemini: 'https://generativelanguage.googleapis.com/v1beta' };

/** Claude models that take output_config.effort, and those that take server-side fallbacks. */
const CLAUDE_EFFORT = /^claude-(fable|mythos|opus-5|opus-4-[678]|sonnet-5|sonnet-4-6|haiku-5)/;
const CLAUDE_FALLBACK = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

export class UpstreamError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const upstream = (provider, status, detail) => {
  const who = { claude: 'Claude', openai: 'OpenAI', grok: 'Grok', gemini: 'Gemini' }[provider] || provider;
  if (status === 401 || status === 403) return new UpstreamError(401, `${who} rejected the API key (${status})`);
  if (status === 404) return new UpstreamError(400, `${who}: unknown model (404)`);
  if (status === 429) return new UpstreamError(429, `${who} rate limit reached; try again shortly`);
  if (status === 400 || status === 413 || status === 422) return new UpstreamError(400, `${who} did not accept the request: ${String(detail || '').slice(0, 300)}`);
  return new UpstreamError(502, `${who} error ${status || ''}: ${String(detail || 'unreachable').slice(0, 200)}`.trim());
};

async function postJson(provider, fetchImpl, url, headers, body) {
  let r;
  try {
    r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(300_000) });
  } catch (e) {
    throw upstream(provider, 0, e.name === 'TimeoutError' ? 'timeout' : e.message);
  }
  const text = await r.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: { message: text.slice(0, 300) } };
  }
  if (!r.ok) throw upstream(provider, r.status, data.error?.message || data.message || text);
  return data;
}

export async function answer({ provider, key, model, system, parts, effort = 'medium', fetchImpl = (...a) => fetch(...a), maxTokens = 16000 }) {
  const m = model || DEFAULT_MODELS[provider];
  if (provider === 'claude') return claude({ key, model: m, system, parts, effort, fetchImpl, maxTokens });
  if (provider === 'openai' || provider === 'grok') return chat(provider, { key, model: m, system, parts, fetchImpl, maxTokens });
  if (provider === 'gemini') return gemini({ key, model: m, system, parts, fetchImpl, maxTokens });
  throw new UpstreamError(400, `unknown provider ${provider}`);
}

// ------------------------------------------------------------------ Claude (official SDK)

async function claude({ key, model, system, parts, effort, fetchImpl, maxTokens }) {
  const client = new Anthropic({ apiKey: key, maxRetries: 2, fetch: fetchImpl });
  const content = parts.map((p) => {
    if (p.type === 'image') return { type: 'image', source: { type: 'base64', media_type: p.mime, data: p.data } };
    if (p.type === 'pdf') return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.data }, ...(p.label ? { title: p.label } : {}) };
    return { type: 'text', text: p.text };
  });
  const params = { model, max_tokens: maxTokens, system, messages: [{ role: 'user', content }], ...(CLAUDE_EFFORT.test(model) && effort ? { output_config: { effort } } : {}) };
  let res;
  try {
    // refusal fallbacks on by default for the models that support them
    res = CLAUDE_FALLBACK.has(model) ? await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }) : await client.messages.create(params);
  } catch (e) {
    throw upstream('claude', e?.status || 0, e?.error?.error?.message || e?.message);
  }
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
  return { text, model: res.model, usage: res.usage, ...(res.stop_reason === 'refusal' ? { refusal: res.stop_details?.category || 'declined' } : {}), ...(res.stop_reason === 'max_tokens' ? { truncated: true } : {}) };
}

// ------------------------------------------------------------------ OpenAI / Grok

async function chat(provider, { key, model, system, parts, fetchImpl, maxTokens }) {
  const content = parts.map((p) => {
    if (p.type === 'image') return { type: 'image_url', image_url: { url: `data:${p.mime};base64,${p.data}` } };
    if (p.type === 'pdf') return { type: 'file', file: { filename: `${p.label || 'document'}.pdf`, file_data: `data:application/pdf;base64,${p.data}` } };
    return { type: 'text', text: p.text };
  });
  const data = await postJson(provider, fetchImpl, `${BASE[provider]}/chat/completions`, { authorization: `Bearer ${key}` }, {
    model,
    ...(provider === 'openai' ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens }),
    messages: [
      { role: 'system', content: system },
      { role: 'user', content },
    ],
  });
  const c = data.choices?.[0];
  return { text: String(c?.message?.content || '').trim(), model: data.model || model, usage: data.usage, ...(c?.finish_reason === 'length' ? { truncated: true } : {}), ...(c?.finish_reason === 'content_filter' ? { refusal: 'content_filter' } : {}) };
}

// ------------------------------------------------------------------ Gemini

async function gemini({ key, model, system, parts, fetchImpl, maxTokens }) {
  const gparts = parts.map((p) => (p.type === 'text' ? { text: p.text } : { inline_data: { mime_type: p.mime, data: p.data } }));
  const data = await postJson('gemini', fetchImpl, `${BASE.gemini}/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': key }, {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: gparts }],
    generationConfig: { maxOutputTokens: maxTokens },
  });
  const c = data.candidates?.[0];
  const text = (c?.content?.parts || []).map((x) => x.text || '').join('').trim();
  const blocked = data.promptFeedback?.blockReason || (c?.finishReason === 'SAFETY' ? 'SAFETY' : null);
  return { text, model: data.modelVersion || model, usage: data.usageMetadata, ...(blocked ? { refusal: blocked } : {}), ...(c?.finishReason === 'MAX_TOKENS' ? { truncated: true } : {}) };
}

// ------------------------------------------------------------------ speech to text

/** Words spoken in a sound file, by OpenAI (Whisper) or Gemini, with the caller's key. */
export async function transcribe({ provider, key, data, mime, language, fetchImpl = (...a) => fetch(...a) }) {
  if (provider === 'openai') {
    const form = new FormData();
    form.append('model', TRANSCRIBE_MODEL);
    form.append('file', new Blob([data], { type: mime }), `audio.${mime.split('/')[1] === 'mpeg' ? 'mp3' : mime.split('/')[1] || 'mp3'}`);
    if (language) form.append('language', language);
    let r;
    try {
      r = await fetchImpl(`${BASE.openai}/audio/transcriptions`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(300_000) });
    } catch (e) {
      throw upstream('openai', 0, e.message);
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw upstream('openai', r.status, j.error?.message);
    return String(j.text || '').trim();
  }
  if (provider === 'gemini') {
    const res = await gemini({
      key,
      model: DEFAULT_MODELS.gemini,
      system: 'You transcribe speech. Reply with the exact words spoken, nothing else. If there is no speech, reply with an empty line.',
      parts: [{ type: 'audio', mime, data: Buffer.from(data).toString('base64') }, { type: 'text', text: `Transcribe this audio${language ? ` (language: ${language})` : ''}.` }],
      fetchImpl,
      maxTokens: 8000,
    });
    return res.text;
  }
  throw new UpstreamError(400, `no speech-to-text for ${provider}`);
}
