/**
 * BYOK providers behind one adapter shape, so one agent loop drives all of them:
 *
 *   const a = createAdapter('claude', { key, model, system, tools });
 *   a.user('summarise revenue');
 *   const step = await a.step();      // { text, calls: [{ id, name, input }], stop, refusal? }
 *   a.results([{ id, name, output, isError }]);
 *
 * Claude goes through the official @anthropic-ai/sdk (browser mode: the key is the user's own and
 * never leaves their browser except to Anthropic). OpenAI and xAI Grok use the OpenAI-compatible
 * Chat Completions endpoint; Gemini uses generateContent. All calls go straight from the browser
 * to the provider, or, when the user turns it on, through their own Omni API relay (for providers
 * that refuse browser requests).
 */
import Anthropic from '@anthropic-ai/sdk';

export const PROVIDERS = {
  claude: { label: 'Claude (Anthropic)', model: 'claude-opus-5-5', models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'], keyHint: 'sk-ant-…', keyUrl: 'https://platform.claude.com/settings/keys' },
  openai: { label: 'OpenAI', model: '', models: [], keyHint: 'sk-…', keyUrl: 'https://platform.openai.com/api-keys', base: 'https://api.openai.com/v1' },
  grok: { label: 'Grok (xAI)', model: '', models: [], keyHint: 'xai-…', keyUrl: 'https://console.x.ai', base: 'https://api.x.ai/v1' },
  gemini: { label: 'Gemini (Google)', model: '', models: [], keyHint: 'AIza…', keyUrl: 'https://aistudio.google.com/apikey', base: 'https://generativelanguage.googleapis.com/v1beta' },
};

/** Claude models that take output_config.effort, and those that take server-side fallbacks. */
const CLAUDE_EFFORT = /^claude-(fable|mythos|opus-5|opus-4-[678]|sonnet-5|sonnet-4-6|haiku-5)/;
const CLAUDE_FALLBACK = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);

const relayBase = (relay, provider) => `${relay.replace(/\/+$/, '')}/api/ai/relay/${provider}`;

export function createAdapter(provider, opts) {
  if (provider === 'claude') return claudeAdapter(opts);
  if (provider === 'openai' || provider === 'grok') return openaiAdapter(provider, opts);
  if (provider === 'gemini') return geminiAdapter(opts);
  throw new Error(`unknown provider ${provider}`);
}

// ------------------------------------------------------------------ Claude (official SDK)

function claudeAdapter({ key, model, system, tools = [], effort = 'medium', relay = '', client, maxTokens = 16000 }) {
  const m = model || PROVIDERS.claude.model;
  const api = client || new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2, ...(relay ? { baseURL: relayBase(relay, 'anthropic') } : {}) });
  const messages = [];
  const toolDefs = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema }));
  return {
    provider: 'claude',
    model: m,
    messages,
    user(text) {
      messages.push({ role: 'user', content: text });
    },
    async step() {
      const params = { model: m, max_tokens: maxTokens, system, messages, ...(toolDefs.length ? { tools: toolDefs } : {}), ...(CLAUDE_EFFORT.test(m) && effort ? { output_config: { effort } } : {}) };
      let res;
      try {
        // refusal fallbacks on by default for the models that support them
        res = CLAUDE_FALLBACK.has(m)
          ? await api.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
          : await api.messages.create(params);
      } catch (e) {
        throw claudeError(e);
      }
      messages.push({ role: 'assistant', content: res.content }); // unchanged: thinking/fallback blocks included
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

function claudeError(e) {
  let msg = e?.message || String(e);
  if (e instanceof Anthropic.AuthenticationError) msg = 'Claude rejected the API key (401). Check it in AI Studio → Keys.';
  else if (e instanceof Anthropic.PermissionDeniedError) msg = 'This key cannot use that model (403).';
  else if (e instanceof Anthropic.NotFoundError) msg = 'Unknown Claude model id (404).';
  else if (e instanceof Anthropic.RateLimitError) msg = 'Claude rate limit reached (429); try again shortly.';
  else if (e instanceof Anthropic.BadRequestError) msg = `Claude rejected the request (400): ${e.message}`;
  else if (e instanceof Anthropic.APIConnectionError) msg = 'Could not reach Anthropic (network or CORS). Try the relay in AI Studio → Keys.';
  else if (e instanceof Anthropic.APIError) msg = `Claude API error ${e.status}: ${e.message}`;
  const err = new Error(msg);
  err.cause = e;
  return err;
}

// ------------------------------------------------------------------ OpenAI-compatible (OpenAI, Grok)

async function httpJSON(fetchImpl, url, init, label) {
  let r;
  try {
    r = await fetchImpl(url, init);
  } catch (e) {
    throw new Error(`Could not reach ${label} (network or CORS). Try the relay in AI Studio → Keys.`);
  }
  const text = await r.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {}
  if (!r.ok) {
    const detail = data?.error?.message || data?.error || text.slice(0, 200);
    if (r.status === 401 || r.status === 403) throw new Error(`${label} rejected the API key (${r.status}). ${detail}`);
    if (r.status === 429) throw new Error(`${label} rate limit reached (429). ${detail}`);
    throw new Error(`${label} error ${r.status}: ${detail}`);
  }
  return data;
}

function openaiAdapter(provider, { key, model, system, tools = [], relay = '', fetchImpl = (...a) => fetch(...a), maxTokens = 8000 }) {
  const meta = PROVIDERS[provider];
  if (!model) throw new Error(`Pick a ${meta.label} model in AI Studio (use "List models").`);
  const base = relay ? relayBase(relay, provider) : meta.base;
  const messages = system ? [{ role: 'system', content: system }] : [];
  const toolDefs = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } }));
  return {
    provider,
    model,
    messages,
    user(text) {
      messages.push({ role: 'user', content: text });
    },
    async step() {
      const body = { model, messages, max_completion_tokens: maxTokens, ...(toolDefs.length ? { tools: toolDefs, tool_choice: 'auto' } : {}) };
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
      if (choice?.finish_reason === 'content_filter' || msg.refusal) return { text: msg.refusal || '', calls: [], stop: 'refusal', refusal: 'content_filter' };
      return { text: (typeof msg.content === 'string' ? msg.content : '').trim(), calls, stop: calls.length ? 'tool_use' : choice?.finish_reason === 'length' ? 'max_tokens' : 'end', model: data?.model, usage: data?.usage };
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

function geminiAdapter({ key, model, system, tools = [], relay = '', fetchImpl = (...a) => fetch(...a), maxTokens = 8000 }) {
  if (!model) throw new Error('Pick a Gemini model in AI Studio (use "List models").');
  const base = relay ? relayBase(relay, 'gemini') : PROVIDERS.gemini.base;
  const contents = [];
  const decl = tools.map((t) => ({ name: t.name, description: t.description, parameters: geminiSchema(t.schema) }));
  let n = 0;
  const synthetic = new Set(); // ids we made up for calls that came without one
  return {
    provider: 'gemini',
    model,
    messages: contents,
    user(text) {
      contents.push({ role: 'user', parts: [{ text }] });
    },
    async step() {
      const body = { contents, generationConfig: { maxOutputTokens: maxTokens }, ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), ...(decl.length ? { tools: [{ functionDeclarations: decl }] } : {}) };
      const data = await httpJSON(fetchImpl, `${base}/models/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) }, 'Gemini');
      const cand = data?.candidates?.[0];
      if (!cand) return { text: '', calls: [], stop: 'refusal', refusal: data?.promptFeedback?.blockReason || 'blocked' };
      const content = cand.content || { role: 'model', parts: [] };
      contents.push({ role: 'model', parts: content.parts || [] });
      const parts = content.parts || [];
      const calls = parts.filter((p) => p.functionCall).map((p) => {
        let id = p.functionCall.id;
        if (!id) {
          id = `omni-call-${++n}`;
          synthetic.add(id);
        }
        return { id, name: p.functionCall.name, input: p.functionCall.args || {} };
      });
      if (cand.finishReason === 'SAFETY' || cand.finishReason === 'PROHIBITED_CONTENT') return { text: '', calls: [], stop: 'refusal', refusal: cand.finishReason };
      return { text: parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('\n').trim(), calls, stop: calls.length ? 'tool_use' : cand.finishReason === 'MAX_TOKENS' ? 'max_tokens' : 'end', usage: data?.usageMetadata };
    },
    results(rs) {
      contents.push({ role: 'user', parts: rs.map((r) => ({ functionResponse: { name: r.name, ...(synthetic.has(r.id) ? {} : { id: r.id }), response: r.isError ? { error: String(r.output) } : { result: String(r.output) } } })) });
    },
  };
}

// ------------------------------------------------------------------ model lists

export async function listModels(provider, { key, relay = '', fetchImpl = (...a) => fetch(...a), client } = {}) {
  if (provider === 'claude') {
    const api = client || new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, ...(relay ? { baseURL: relayBase(relay, 'anthropic') } : {}) });
    try {
      const page = await api.models.list({ limit: 100 });
      return page.data.map((m) => m.id);
    } catch (e) {
      throw claudeError(e);
    }
  }
  const meta = PROVIDERS[provider];
  const base = relay ? relayBase(relay, provider) : meta.base;
  if (provider === 'gemini') {
    const d = await httpJSON(fetchImpl, `${base}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } }, 'Gemini');
    return (d.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, ''));
  }
  const d = await httpJSON(fetchImpl, `${base}/models`, { headers: { authorization: `Bearer ${key}` } }, meta.label);
  return (d.data || []).map((m) => m.id).sort();
}
