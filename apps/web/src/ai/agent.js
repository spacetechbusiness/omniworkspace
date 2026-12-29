/**
 * Agentic loop over the chosen AI's adapter (providers.js: Omnistack, Claude, OpenAI, Gemini, Grok). The model sees the workspace through tools (built-in
 * and MCP); tools that change things can require the user's approval first. The loop is bounded
 * (maxSteps) and every step is reported through onEvent for the chat transcript.
 */
import { createAdapter, providerOf } from './providers.js';

/**
 * @param {object} o
 * @param {string} [o.provider]  omnistack | claude | openai | gemini | grok (default: the one chosen in AI Studio)
 * @param {object} [o.settings]  app settings (the API base Omnistack goes through)
 * @param {string} [o.model]     the model (an Omnistack tier, a model id, or "latest"); default: the one chosen in AI Studio
 * @param {Array<{name, description, schema, mutates?, run(input): Promise<string>}>} o.tools
 * @param {(call, tool) => Promise<boolean|'once'>} [o.approve] asked before a mutating tool runs (and
 *   always before a consent tool: connecting a server); 'once' = allowed for this session only
 * @param {(ev) => void} [o.onEvent] {type: 'text'|'call'|'result'|'denied'|'refusal'|'done'|'error'}
 */
export async function runAgent({ provider, model, system, prompt, tools = [], approve, onEvent = () => {}, maxSteps = 8, adapter, settings, signal }) {
  const byName = new Map(tools.map((t) => [t.name, t]));
  const p = provider || providerOf(settings);
  const a = adapter || createAdapter(p, { model: model || settings?.ai?.models?.[p], system, tools, settings });
  a.user(prompt);
  let final = '';
  for (let step = 0; step < maxSteps; step++) {
    if (signal?.aborted) {
      onEvent({ type: 'error', message: 'stopped' });
      return { text: final, stopped: true, adapter: a };
    }
    const r = await a.step();
    if (r.text) {
      final = r.text;
      onEvent({ type: 'text', text: r.text, model: r.model });
    }
    if (r.stop === 'refusal') {
      onEvent({ type: 'refusal', category: r.refusal });
      return { text: final, refusal: r.refusal, adapter: a };
    }
    if (r.stop === 'pause') continue;
    if (r.stop !== 'tool_use') {
      onEvent({ type: 'done', stop: r.stop, steps: step + 1 });
      return { text: final, stop: r.stop, adapter: a };
    }
    // read-only calls of one step run at the same time (faster); anything that changes the board,
    // or needs the person's consent, runs one at a time in the order the model asked
    const one = async (call) => {
      const tool = byName.get(call.name);
      onEvent({ type: 'call', call });
      if (!tool) return { ...call, output: `Unknown tool ${call.name}`, isError: true };
      if (call.input?.__invalid !== undefined) return { ...call, output: 'Arguments were not valid JSON; call again with a JSON object.', isError: true };
      const problem = validate(tool.schema, call.input);
      if (problem) return { ...call, output: `Invalid arguments: ${problem}`, isError: true };
      let approval = true;
      // consent tools (connecting a new server) always ask, even when the component does not
      if ((tool.mutates && approve) || tool.consent) {
        approval = approve ? await approve(call, tool) : false;
        if (!approval) {
          onEvent({ type: 'denied', call });
          return { ...call, output: tool.consent ? "The user chose Don't connect. Do not ask again for this one." : 'The user declined this action. Ask before trying something else.', isError: true };
        }
      }
      try {
        const out = await tool.run(call.input || {}, { approval });
        const text = typeof out === 'string' ? out : JSON.stringify(out);
        onEvent({ type: 'result', call, output: text });
        return { ...call, output: text.length > 20000 ? `${text.slice(0, 20000)}… [truncated ${text.length - 20000} chars]` : text };
      } catch (e) {
        onEvent({ type: 'result', call, output: `Error: ${e.message}`, isError: true });
        return { ...call, output: `Error: ${e.message}`, isError: true };
      }
    };
    const results = new Array(r.calls.length);
    const quick = r.calls.map((c, i) => [c, i]).filter(([c]) => !byName.get(c.name)?.mutates && !byName.get(c.name)?.consent);
    await Promise.all(quick.map(async ([c, i]) => (results[i] = await one(c))));
    for (const [c, i] of r.calls.map((x, j) => [x, j])) if (!results[i]) results[i] = await one(c);
    a.results(results);
  }
  onEvent({ type: 'done', stop: 'max_steps', steps: maxSteps });
  return { text: final, stop: 'max_steps', adapter: a };
}

/** Small JSON-schema check (type/required/enum) so bad model arguments never reach a tool. */
export function validate(schema, value) {
  if (!schema) return null;
  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return 'expected an object';
    for (const k of schema.required || []) if (value[k] === undefined) return `missing "${k}"`;
    for (const [k, v] of Object.entries(value)) {
      const s = schema.properties?.[k];
      if (!s) {
        if (schema.additionalProperties === false) return `unexpected "${k}"`;
        continue;
      }
      const p = validate(s, v);
      if (p) return `${k}: ${p}`;
    }
    return null;
  }
  if (schema.enum && !schema.enum.includes(value)) return `must be one of ${schema.enum.join(', ')}`;
  if (schema.type === 'string' && typeof value !== 'string') return 'expected a string';
  if ((schema.type === 'number' || schema.type === 'integer') && (typeof value !== 'number' || !Number.isFinite(value))) return 'expected a number';
  if (schema.type === 'integer' && !Number.isInteger(value)) return 'expected an integer';
  if (schema.type === 'boolean' && typeof value !== 'boolean') return 'expected true or false';
  if (schema.type === 'array') {
    if (!Array.isArray(value)) return 'expected an array';
    for (let i = 0; i < value.length; i++) {
      const p = validate(schema.items, value[i]);
      if (p) return `[${i}]: ${p}`;
    }
  }
  return null;
}
