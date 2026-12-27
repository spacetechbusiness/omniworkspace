/**
 * The AI behind the app is one model: the owner's Omnistack on Kaggle (see omnistack.js). This
 * file gives it the adapter shape the agent loop drives:
 *
 *   const a = createAdapter('omnistack', { system, tools, model: 'auto', settings });
 *   a.user('summarise revenue');
 *   const step = await a.step();      // { text, calls: [{ id, name, input }], stop }
 *   a.results([{ id, name, output, isError }]);
 *
 * Omnistack answers text, not structured tool calls, so tools travel as text: the prompt lists
 * each tool with its arguments and asks for lines "CALL <name> <JSON arguments>"; the reply's CALL
 * lines become tool calls, the rest is the answer. Results go back in the next prompt under
 * [Tool results]. Every argument is still checked against the tool's schema by the agent loop.
 */
import { ask, health, TIERS } from './omnistack.js';

export const PROVIDERS = {
  omnistack: { label: 'Omnistack (Kaggle)', model: 'auto', models: TIERS, keyHint: 'omni_…', keyUrl: 'https://www.kaggle.com/code/kumarandatascientist/omnistack-2-rest-api' },
};
export const DEFAULT_PROVIDER = 'omnistack';
/** Old saved settings may name a provider that is gone: everything is Omnistack now. */
export const providerOf = () => DEFAULT_PROVIDER;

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

export function createAdapter(provider = DEFAULT_PROVIDER, { system = '', tools = [], model = 'auto', settings, askImpl = ask, maxTokens = 700 } = {}) {
  if (provider !== DEFAULT_PROVIDER) throw new Error(`unknown provider ${provider}`);
  const tier = TIERS.includes(model) ? model : 'auto';
  const turns = [];
  return {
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

/** The tiers the connected Omnistack can run now ('auto' first). */
export async function listModels(provider = DEFAULT_PROVIDER, { settings, fetchImpl } = {}) {
  const h = await health(settings, fetchImpl ? { fetchImpl } : {});
  return ['auto', ...(h.tiers || [])];
}
