/**
 * Agentic loop over any provider adapter. The model sees the workspace through tools (built-in
 * and MCP); tools that change things can require the user's approval first. The loop is bounded
 * (maxSteps) and every step is reported through onEvent for the chat transcript.
 */
import { createAdapter } from './providers.js';

/**
 * @param {object} o
 * @param {string} o.provider  'claude' | 'openai' | 'grok' | 'gemini'
 * @param {Array<{name, description, schema, mutates?, run(input): Promise<string>}>} o.tools
 * @param {(call) => Promise<boolean>} [o.approve] asked before a mutating tool runs
 * @param {(ev) => void} [o.onEvent] {type: 'text'|'call'|'result'|'denied'|'refusal'|'done'|'error'}
 */
export async function runAgent({ provider, key, model, system, prompt, tools = [], approve, onEvent = () => {}, maxSteps = 8, adapter, relay, effort, signal }) {
  const byName = new Map(tools.map((t) => [t.name, t]));
  const a = adapter || createAdapter(provider, { key, model, system, tools, relay, effort });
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
    const results = [];
    for (const call of r.calls) {
      const tool = byName.get(call.name);
      onEvent({ type: 'call', call });
      if (!tool) {
        results.push({ ...call, output: `Unknown tool ${call.name}`, isError: true });
        continue;
      }
      if (call.input?.__invalid !== undefined) {
        results.push({ ...call, output: 'Arguments were not valid JSON; call again with a JSON object.', isError: true });
        continue;
      }
      const problem = validate(tool.schema, call.input);
      if (problem) {
        results.push({ ...call, output: `Invalid arguments: ${problem}`, isError: true });
        continue;
      }
      if (tool.mutates && approve && !(await approve(call, tool))) {
        onEvent({ type: 'denied', call });
        results.push({ ...call, output: 'The user declined this action. Ask before trying something else.', isError: true });
        continue;
      }
      try {
        const out = await tool.run(call.input || {});
        const text = typeof out === 'string' ? out : JSON.stringify(out);
        results.push({ ...call, output: text.length > 20000 ? `${text.slice(0, 20000)}… [truncated ${text.length - 20000} chars]` : text });
        onEvent({ type: 'result', call, output: text });
      } catch (e) {
        results.push({ ...call, output: `Error: ${e.message}`, isError: true });
        onEvent({ type: 'result', call, output: `Error: ${e.message}`, isError: true });
      }
    }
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
