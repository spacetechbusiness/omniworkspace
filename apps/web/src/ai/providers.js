/**
 * The AIs behind the app, one adapter shape for all of them, so one agent loop drives any:
 *
 *   const a = createAdapter('claude', { system, tools, settings });
 *   a.user('summarise revenue');
 *   const step = await a.step();      // { text, calls: [{ id, name, input }], stop, refusal? }
 *   a.results([{ id, name, output, isError }]);
 *
 *   omnistack  your own model on Kaggle, through the Omni API (omnistack.js). Tools travel as text.
 *   claude     Anthropic, through the official @anthropic-ai/sdk (loaded on first use)
 *   openai     OpenAI Chat Completions
 *   gemini     Google Gemini generateContent
 *   grok       xAI, OpenAI-compatible Chat Completions
 *
 * Bring your own key: the keys are saved in this browser only (keys.js, AI Studio → Keys) and go
 * from the browser straight to the provider, or, when "relay" is on, through your own Omni API
 * (/api/ai/relay, which stores and logs nothing). Model "latest" asks the provider for its model
 * list and picks the newest chat model (pickLatest), so the app never goes stale.
 */
import { ask, health, TIERS, omnistackReady } from './omnistack.js';
import { getKey } from './keys.js';
import { apiBase } from '../lib/api.js';

export const PROVIDERS = {
  omnistack: { label: 'Omnistack (your Kaggle model)', model: 'auto', models: TIERS, keyHint: 'omni_…', keyUrl: 'https://www.kaggle.com/code/kumarandatascientist/omnistack-2-rest-api', byok: false },
  claude: { label: 'Claude (Anthropic)', model: 'claude-opus-5-5', models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'], keyHint: 'sk-ant-…', keyUrl: 'https://platform.claude.com/settings/keys', byok: true },
  openai: { label: 'OpenAI', model: 'latest', models: ['latest'], keyHint: 'sk-…', keyUrl: 'https://platform.openai.com/api-keys', base: 'https://api.openai.com/v1', byok: true },
  gemini: { label: 'Google Gemini', model: 'latest', models: ['latest'], keyHint: 'AIza…', keyUrl: 'https://aistudio.google.com/apikey', base: 'https://generativelanguage.googleapis.com/v1beta', byok: true },
  grok: { label: 'Grok (xAI)', model: 'latest', models: ['latest'], keyHint: 'xai-…', keyUrl: 'https://console.x.ai', base: 'https://api.x.ai/v1', byok: true },
};
export const PROVIDER_IDS = Object.keys(PROVIDERS);
export const BYOK_PROVIDERS = PROVIDER_IDS.filter((p) => PROVIDERS[p].byok);
export const DEFAULT_PROVIDER = 'omnistack';

/** The provider the settings name, if the app knows it. */
export const providerOf = (settings) => (PROVIDERS[settings?.ai?.provider] ? settings.ai.provider : DEFAULT_PROVIDER);

/** Can the chosen AI be asked now? Omnistack needs the Omni API; the others need their key. */
export function aiReady(settings, provider = providerOf(settings)) {
  if (provider === 'omnistack') return omnistackReady(settings);
  return Boolean(getKey(provider));
}

/** Claude models that take output_config.effort, and those that take server-side fallbacks. */
const CLAUDE_EFFORT = /^claude-(fable|mythos|opus-5|opus-4-[678]|sonnet-5|sonnet-4-6|haiku-5)/;
const CLAUDE_FALLBACK = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);

const RELAY_NAME = { claude: 'anthropic', openai: 'openai', gemini: 'gemini', grok: 'grok' };
export const relayBase = (relay, provider) => `${relay.replace(/\/+$/, '')}/api/ai/relay/${RELAY_NAME[provider] || provider}`;
const relayOf = (settings) => (settings?.ai?.relay ? apiBase(settings) || '' : '');

// ------------------------------------------------------------------ picking the newest model

/** Ids that are not chat models: embeddings, speech, images, moderation, search, realtime. */
const NOT_CHAT = /embed|whisper|tts|speech|audio|transcri|dall-?e|image|imagen|veo|vision-preview|moderation|search|realtime|aqa|babbage|davinci|instruct|computer|robotics|learnlm|gemma|nano-banana|live|native|-001$|codex-mini|deep-research/;

/** The version numbers in an id, as a sortable list ("gpt-6.3-astra" -> [6, 3]). Dates are ignored. */
const versionOf = (id) =>
  (String(id).replace(/\d{4}-\d{2}-\d{2}|\d{8}/g, '').match(/\d+(?:\.\d+)*/g) || [])
    .filter((n) => !/^\d{4,}$/.test(n))
    .join('.')
    .split('.')
    .filter(Boolean)
    .map(Number);
const cmpVer = (a, b) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? -1) - (b[i] ?? -1);
    if (d) return d;
  }
  return 0;
};

/**
 * The newest general chat model in a provider's model list: highest version first; at equal
 * versions a stable id beats a preview or experiment, the flagship beats the small ones (mini,
 * lite, nano, flash, haiku), and an alias beats a dated snapshot. O(n log n).
 */
export function pickLatest(provider, ids = []) {
  const prefix = { claude: /^claude-/, openai: /^(gpt|o\d)/, gemini: /^gemini-/, grok: /^grok-/ }[provider] || /./;
  const pool = ids.map((x) => String(x).replace(/^models\//, '')).filter((id) => prefix.test(id) && !NOT_CHAT.test(id));
  if (!pool.length) return null;
  const rank = (id) => [
    /preview|exp|beta|alpha|test/.test(id) ? 0 : 1,
    /mini|nano|lite|small|fast|haiku/.test(id) ? 0 : 1,
    /\d{4}-?\d{2}-?\d{2}|-\d{4}$/.test(id) ? 0 : 1,
  ];
  return [...pool].sort((a, b) => cmpVer(versionOf(b), versionOf(a)) || cmpVer(rank(b), rank(a)) || a.length - b.length)[0];
}

const latestCache = new Map();
/** "latest" -> the newest model id (asked once per provider and key, then remembered). */
async function resolveModel(provider, model, opts) {
  if (model && model !== 'latest') return model;
  const k = `${provider}:${(opts.key || '').slice(-6)}`;
  if (!latestCache.has(k)) latestCache.set(k, listModels(provider, opts).then((ids) => pickLatest(provider, ids)));
  try {
    const id = await latestCache.get(k);
    if (!id) throw new Error(`${PROVIDERS[provider].label} returned no chat model for this key.`);
    return id;
  } catch (e) {
    latestCache.delete(k);
    throw e;
  }
}

export function createAdapter(provider = DEFAULT_PROVIDER, opts = {}) {
  const settings = opts.settings;
  const o = { ...opts, key: opts.key ?? (provider === 'omnistack' ? '' : getKey(provider)), relay: opts.relay ?? relayOf(settings), effort: opts.effort ?? settings?.ai?.effort ?? 'medium' };
  if (provider === 'omnistack') return omnistackAdapter(o);
  if (!PROVIDERS[provider]) throw new Error(`unknown provider ${provider}`);
  if (!o.key && !o.client) throw new Error(`Add your ${PROVIDERS[provider].label} key in AI Studio → Keys first.`);
  if (provider === 'claude') return claudeAdapter(o);
  if (provider === 'gemini') return geminiAdapter(o);
  return openaiAdapter(provider, o);
}

// ------------------------------------------------------------------ Omnistack (text tools)

/** A JSON schema as one short line: {"title": string, "nodes": [{"id": string, "shape": "process"|"decision"}], "x"?: number}. */
export function compact(schema, depth = 0) {
  if (!schema || depth > 4) return 'any';
  if (schema.enum) return schema.enum.map((e) => JSON.stringify(e)).join('|');
  if (schema.type === 'array') return `[${compact(schema.items, depth + 1)}, …]`;
  if (schema.type === 'object' || schema.properties) {
    const req = new Set(schema.required || []);
    const fields = Object.entries(schema.properties || {}).map(([k, v]) => `"${k}"${req.has(k) ? '' : '?'}: ${compact(v, depth + 1)}${v.description && depth === 0 ? ` (${v.description})` : ''}`);
    return `{${fields.join(', ')}}`;
  }
  return schema.type || 'any';
}

/** The whole conversation as one prompt. Only results since the last request go under [Tool results]. */
export function buildPrompt(system, tools, turns) {
  const out = [];
  if (system) out.push(system.trim());
  if (tools.length) {
    out.push(
      [
        '[Tools]',
        'You can act on the user\'s workspace with these tools. To use tools, end your reply with one line per call, exactly:',
        'CALL <tool name> <JSON arguments on one line>',
        'and nothing after those lines. Use only these names and arguments. With the results, or when no tool is needed, answer normally with no CALL lines.',
        ...tools.map((t) => `- ${t.name}: ${t.description || ''} Arguments: ${compact(t.schema)}`),
      ].join('\n'),
    );
  }
  const lastUser = turns.map((t) => t.role).lastIndexOf('user');
  const history = turns.slice(0, lastUser).map((t) => `${t.role === 'user' ? 'User' : t.role === 'assistant' ? 'Assistant' : 'Tool results'}: ${t.text}`);
  if (history.length) out.push(`[Conversation]\n${history.join('\n')}`);
  out.push(`[Request]\n${turns[lastUser]?.text || ''}`);
  const after = turns.slice(lastUser + 1);
  if (after.length) out.push(`[Tool results]\n${after.map((t) => (t.role === 'assistant' ? `(you said) ${t.text}` : t.text)).join('\n')}`);
  return out.join('\n\n');
}

const CALL = /^\s*CALL\s+([A-Za-z0-9_.:-]+)\s*(\{.*\})?\s*$/;

/** A reply -> { text without the CALL lines, calls }. Bad JSON is marked __invalid for the loop. */
export function parseCalls(reply) {
  const calls = [];
  const keep = [];
  let n = 0;
  for (const line of String(reply || '').split('\n')) {
    const m = CALL.exec(line);
    if (!m) {
      keep.push(line);
      continue;
    }
    let input = {};
    if (m[2]) {
      try {
        input = JSON.parse(m[2]);
      } catch {
        input = { __invalid: m[2] };
      }
    }
    calls.push({ id: `c${++n}`, name: m[1], input });
  }
  return { text: keep.join('\n').trim(), calls };
}

function omnistackAdapter({ system = '', tools = [], model = 'auto', settings, askImpl = ask, maxTokens = 700 }) {
  const tier = TIERS.includes(model) ? model : 'auto';
  const turns = [];
  return {
    provider: 'omnistack',
    user(text) {
      turns.push({ role: 'user', text: String(text) });
    },
    async step() {
      const r = await askImpl({ text: buildPrompt(system, tools, turns), outputs: ['text'], tier, settings, extra: { max_tokens: maxTokens } });
      const { text, calls } = parseCalls(r.text);
      turns.push({ role: 'assistant', text: r.text });
      return { text, calls, stop: calls.length ? 'tool_use' : 'end', model: `omnistack${r.tier ? ` · ${r.tier}` : ''}` };
    },
    results(rs) {
      turns.push({ role: 'results', text: rs.map((x) => `- ${x.name}${x.isError ? ' (error)' : ''}: ${String(x.output).slice(0, 4000)}`).join('\n') });
    },
  };
}

// ------------------------------------------------------------------ Claude (official SDK)

let sdk = null;
const loadSdk = () => (sdk ||= import('@anthropic-ai/sdk').then((m) => m.default || m.Anthropic));

async function claudeClient({ key, relay, client }) {
  if (client) return { api: client, Anthropic: null };
  const Anthropic = await loadSdk();
  return { api: new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2, ...(relay ? { baseURL: relayBase(relay, 'claude') } : {}) }), Anthropic };
}

function claudeAdapter({ key, model, system, tools = [], effort = 'medium', relay = '', client, maxTokens = 16000 }) {
  const messages = [];
  const toolDefs = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema }));
  let conn = null;
  return {
    provider: 'claude',
    messages,
    user(text) {
      messages.push({ role: 'user', content: text });
    },
    async step() {
      conn ||= await claudeClient({ key, relay, client });
      const { api, Anthropic } = conn;
      const m = model && model !== 'latest' ? model : PROVIDERS.claude.model;
      const params = { model: m, max_tokens: maxTokens, system, messages, ...(toolDefs.length ? { tools: toolDefs } : {}), ...(CLAUDE_EFFORT.test(m) && effort ? { output_config: { effort } } : {}) };
      let res;
      try {
        // refusal fallbacks on by default for the models that support them
        res = CLAUDE_FALLBACK.has(m)
          ? await api.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
          : await api.messages.create(params);
      } catch (e) {
        throw claudeError(e, Anthropic);
      }
      if (res.content?.length) messages.push({ role: 'assistant', content: res.content }); // unchanged: thinking and fallback blocks included
      const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      const calls = res.content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, input: b.input || {} }));
      if (res.stop_reason === 'refusal') return { text, calls: [], stop: 'refusal', refusal: res.stop_details?.category || 'declined', model: res.model };
      if (res.stop_reason === 'pause_turn') return { text, calls: [], stop: 'pause', model: res.model };
      return { text, calls, stop: calls.length ? 'tool_use' : res.stop_reason === 'max_tokens' ? 'max_tokens' : 'end', model: res.model, usage: res.usage };
    },
    results(rs) {
      messages.push({ role: 'user', content: rs.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: String(r.output), ...(r.isError ? { is_error: true } : {}) })) });
    },
  };
}

function claudeError(e, A) {
  let msg = e?.message || String(e);
  const is = (name) => (A && A[name] ? e instanceof A[name] : e?.constructor?.name === name);
  if (is('AuthenticationError')) msg = 'Claude rejected the API key (401). Check it in AI Studio → Keys.';
  else if (is('PermissionDeniedError')) msg = 'This key cannot use that model (403).';
  else if (is('NotFoundError')) msg = 'Unknown Claude model id (404).';
  else if (is('RateLimitError')) msg = 'Claude rate limit reached (429); try again shortly.';
  else if (is('BadRequestError')) msg = `Claude rejected the request (400): ${e.message}`;
  else if (is('APIConnectionError')) msg = 'Could not reach Anthropic (network or CORS). Turn on the relay in AI Studio → Keys.';
  else if (is('APIError') && e.status) msg = `Claude API error ${e.status}: ${e.message}`;
  const err = new Error(msg);
  err.cause = e;
  return err;
}

// ------------------------------------------------------------------ OpenAI-compatible (OpenAI, Grok)

async function httpJSON(fetchImpl, url, init, label) {
  let r;
  try {
    r = await fetchImpl(url, init);
  } catch {
    throw new Error(`Could not reach ${label} (network or CORS). Turn on the relay in AI Studio → Keys.`);
  }
  const text = await r.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {}
  if (!r.ok) {
    const detail = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || text.slice(0, 200);
    if (r.status === 401 || r.status === 403) throw new Error(`${label} rejected the API key (${r.status}). ${detail}`);
    if (r.status === 429) throw new Error(`${label} rate limit reached (429). ${detail}`);
    throw new Error(`${label} error ${r.status}: ${detail}`);
  }
  return data;
}

const doFetch = (...a) => fetch(...a);

function openaiAdapter(provider, { key, model, system, tools = [], relay = '', fetchImpl = doFetch, maxTokens = 8000 }) {
  const meta = PROVIDERS[provider];
  const base = relay ? relayBase(relay, provider) : meta.base;
  const messages = system ? [{ role: 'system', content: system }] : [];
  const toolDefs = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } }));
  return {
    provider,
    messages,
    user(text) {
      messages.push({ role: 'user', content: text });
    },
    async step() {
      const m = await resolveModel(provider, model, { key, relay, fetchImpl });
      const body = { model: m, messages, max_completion_tokens: maxTokens, ...(toolDefs.length ? { tools: toolDefs, tool_choice: 'auto' } : {}) };
      const data = await httpJSON(fetchImpl, `${base}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(body) }, meta.label);
      const choice = data?.choices?.[0];
      const msg = choice?.message || { role: 'assistant', content: '' };
      messages.push(msg);
      const calls = (msg.tool_calls || []).map((c) => {
        let input = {};
        try {
          input = JSON.parse(c.function?.arguments || '{}');
        } catch {
          input = { __invalid: c.function?.arguments };
        }
        return { id: c.id, name: c.function?.name, input };
      });
      if (choice?.finish_reason === 'content_filter' || msg.refusal) return { text: msg.refusal || '', calls: [], stop: 'refusal', refusal: 'content_filter', model: data?.model || m };
      return { text: (typeof msg.content === 'string' ? msg.content : '').trim(), calls, stop: calls.length ? 'tool_use' : choice?.finish_reason === 'length' ? 'max_tokens' : 'end', model: data?.model || m, usage: data?.usage };
    },
    results(rs) {
      for (const r of rs) messages.push({ role: 'tool', tool_call_id: r.id, content: String(r.output) });
    },
  };
}

// ------------------------------------------------------------------ Gemini

/** Gemini accepts an OpenAPI subset: no additionalProperties / $schema / defaults. */
export function geminiSchema(s) {
  if (!s || typeof s !== 'object') return s;
  if (Array.isArray(s)) return s.map(geminiSchema);
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (['additionalProperties', '$schema', 'default', 'examples', 'title'].includes(k)) continue;
    out[k] = k === 'properties' ? Object.fromEntries(Object.entries(v).map(([p, d]) => [p, geminiSchema(d)])) : geminiSchema(v);
  }
  return out;
}

function geminiAdapter({ key, model, system, tools = [], relay = '', fetchImpl = doFetch, maxTokens = 8000 }) {
  const base = relay ? relayBase(relay, 'gemini') : PROVIDERS.gemini.base;
  const contents = [];
  const decl = tools.map((t) => ({ name: t.name, description: t.description, parameters: geminiSchema(t.schema) }));
  let n = 0;
  const synthetic = new Set(); // ids made up for calls that came without one
  return {
    provider: 'gemini',
    messages: contents,
    user(text) {
      contents.push({ role: 'user', parts: [{ text }] });
    },
    async step() {
      const m = await resolveModel('gemini', model, { key, relay, fetchImpl });
      const body = { contents, generationConfig: { maxOutputTokens: maxTokens }, ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), ...(decl.length ? { tools: [{ functionDeclarations: decl }] } : {}) };
      const data = await httpJSON(fetchImpl, `${base}/models/${encodeURIComponent(m.replace(/^models\//, ''))}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) }, 'Gemini');
      const cand = data?.candidates?.[0];
      if (!cand) return { text: '', calls: [], stop: 'refusal', refusal: data?.promptFeedback?.blockReason || 'blocked', model: m };
      const parts = cand.content?.parts || [];
      contents.push({ role: 'model', parts }); // unchanged (thought signatures included)
      const calls = parts.filter((p) => p.functionCall).map((p) => {
        let id = p.functionCall.id;
        if (!id) {
          id = `omni-call-${++n}`;
          synthetic.add(id);
        }
        return { id, name: p.functionCall.name, input: p.functionCall.args || {} };
      });
      if (cand.finishReason === 'SAFETY' || cand.finishReason === 'PROHIBITED_CONTENT') return { text: '', calls: [], stop: 'refusal', refusal: cand.finishReason, model: m };
      return { text: parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('\n').trim(), calls, stop: calls.length ? 'tool_use' : cand.finishReason === 'MAX_TOKENS' ? 'max_tokens' : 'end', model: data?.modelVersion || m, usage: data?.usageMetadata };
    },
    results(rs) {
      contents.push({ role: 'user', parts: rs.map((r) => ({ functionResponse: { name: r.name, ...(synthetic.has(r.id) ? {} : { id: r.id }), response: r.isError ? { error: String(r.output) } : { result: String(r.output) } } })) });
    },
  };
}

// ------------------------------------------------------------------ model lists

/** The models a provider offers this key (Omnistack: its tiers). */
export async function listModels(provider = DEFAULT_PROVIDER, { key, relay = '', fetchImpl = doFetch, client, settings } = {}) {
  if (provider === 'omnistack') {
    const h = await health(settings, fetchImpl !== doFetch ? { fetchImpl } : {});
    return ['auto', ...(h.tiers || [])];
  }
  const k = key ?? getKey(provider);
  const r = relay || relayOf(settings);
  if (provider === 'claude') {
    const { api, Anthropic } = await claudeClient({ key: k, relay: r, client });
    try {
      const page = await api.models.list({ limit: 100 });
      return page.data.map((m) => m.id);
    } catch (e) {
      throw claudeError(e, Anthropic);
    }
  }
  const meta = PROVIDERS[provider];
  const base = r ? relayBase(r, provider) : meta.base;
  if (provider === 'gemini') {
    const d = await httpJSON(fetchImpl, `${base}/models?pageSize=200`, { headers: { 'x-goog-api-key': k } }, 'Gemini');
    return (d.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, ''));
  }
  const d = await httpJSON(fetchImpl, `${base}/models`, { headers: { authorization: `Bearer ${k}` } }, meta.label);
  return (d.data || []).map((m) => m.id).sort();
}
