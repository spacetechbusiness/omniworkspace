/**
 * The agent team: one request, several agents inside the app, as fast as it can be done.
 *
 *   1. rules first: a request the command parser reads exactly runs at once, with no model call
 *   2. a planner (one short Omnistack call) splits the rest into at most 4 tasks:
 *        research  web search, pages, connectors: read-only, so they all run at the same time
 *        board     acts on the board (workspace, data, office, planner, MCP / UTCP tools)
 *   3. research agents run in parallel; board agents then run one after another, each given what
 *      research found (so the board work uses the exact facts)
 *   4. a request that is one simple thing skips the plan and runs as one agent
 *
 * Inside each agent, read-only tool calls of a step also run in parallel (agent.js). Anything that
 * changes the board still asks first when the component says so, and connecting a new MCP / UTCP
 * server always asks (Connect · Connect once · Don't connect).
 */
import { runAgent } from './agent.js';
import { createAdapter, providerOf } from './providers.js';
import { ask as askOmnistack } from './omnistack.js';

export const ROLES = {
  research: { groups: ['web'], system: 'You are a research agent inside Omni Workspace. Use web_search and read_page to find exact, current facts for your task. Answer in at most 8 short lines with the facts and their links. Do not change the board.' },
  board: { groups: ['workspace', 'data', 'office', 'planner', 'mcp'], system: null }, // the component's own instructions
};
export const MAX_TASKS = 4;

export function planPrompt(request) {
  return [
    '[System]',
    'You plan work for a team of agents inside Omni Workspace (a board with documents, sheets, slides, calendar, tasks and notes).',
    'Split the request into at most 4 tasks. Each line: TASK research: <what to find on the web>  or  TASK board: <what to do on the board>.',
    'Research tasks run at the same time and give their findings to the board tasks, which run after them. Use research only when facts from the web are needed.',
    'If the request is one simple thing, reply with exactly one TASK line. Reply with TASK lines only.',
    '',
    '[Request]',
    String(request).trim(),
  ].join('\n');
}

/** "TASK research: …" lines -> [{role, text}] (unknown roles become board; at most MAX_TASKS). */
export function readPlan(reply) {
  const out = [];
  for (const line of String(reply || '').split('\n')) {
    const m = /^\s*(?:[-*\d.)]+\s*)?TASK\s+(research|board|web|act)\s*[:\-–]\s*(.+)$/i.exec(line);
    if (!m) continue;
    const role = /research|web/i.test(m[1]) ? 'research' : 'board';
    out.push({ role, text: m[2].trim().slice(0, 600) });
    if (out.length >= MAX_TASKS) break;
  }
  return out;
}

const forGroups = (tools, groups) => tools.filter((t) => groups.some((g) => t.group === g || (g === 'mcp' && t.group?.startsWith('mcp:'))));

/**
 * @param {object} o
 * @param {string} o.request
 * @param {Array} o.tools                every tool the component may use (already picked by group)
 * @param {(text) => Promise<string|null>} [o.fast]  the rules: a result when it ran, else null
 * @param {(ev) => void} [o.onEvent]     events carry agent: 'rules' | 'planner' | 'research 1' | 'board 1' | 'agent'
 */
/** One plain request to a bring-your-own-key AI (no tools): its answer text. */
async function planWith(provider, settings, request) {
  const a = createAdapter(provider, { settings, model: settings?.ai?.models?.[provider], maxTokens: 400 });
  a.user(request);
  return a.step();
}

export async function runTeam({ request, tools = [], fast, settings, model, system, approve, onEvent = () => {}, signal, askImpl = askOmnistack, agentImpl = runAgent, maxSteps = 8 }) {
  const t0 = Date.now();
  const tag = (agent) => (e) => onEvent({ ...e, agent });
  // 1. rules first
  if (fast) {
    const done = await fast(request);
    if (done) {
      onEvent({ type: 'text', text: done, agent: 'rules' });
      return { text: done, via: 'rules', tasks: [], ms: Date.now() - t0 };
    }
  }
  const single = () => agentImpl({ model, settings, system, prompt: request, tools, approve, onEvent: tag('agent'), signal, maxSteps }).then((r) => ({ text: r.text, via: 'agent', tasks: [], ms: Date.now() - t0 }));
  const hasWeb = tools.some((t) => t.group === 'web');
  // 2. plan (only worth it when research could run alongside the board work)
  let tasks = [];
  if (hasWeb) {
    try {
      // Omnistack plans in one call; a bring-your-own-key AI plans through its adapter
      const provider = providerOf(settings);
      const p = provider === 'omnistack' || askImpl !== askOmnistack ? await askImpl({ text: planPrompt(request), outputs: ['text'], tier: model || 'auto', settings, signal, extra: { max_tokens: 220 } }) : await planWith(provider, settings, planPrompt(request));
      tasks = readPlan(p.text);
      // a plan is shown only when it splits the work; one task (or none) is just one agent
      if (tasks.length > 1) onEvent({ type: 'plan', agent: 'planner', tasks });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      onEvent({ type: 'note', agent: 'planner', text: `No plan (${e.message}); one agent does it.` });
    }
  }
  if (tasks.length <= 1) return single();
  // 3. research in parallel, then board work in order
  const research = tasks.filter((t) => t.role === 'research');
  const board = tasks.filter((t) => t.role === 'board');
  const webTools = forGroups(tools, ROLES.research.groups);
  const found = await Promise.all(
    research.map((t, i) =>
      agentImpl({ model, settings, system: ROLES.research.system, prompt: t.text, tools: webTools, approve, onEvent: tag(`research ${i + 1}`), signal, maxSteps: 5 })
        .then((r) => ({ task: t.text, text: r.text || '(nothing found)' }))
        .catch((e) => ({ task: t.text, text: `(failed: ${e.message})` })),
    ),
  );
  const findings = found.map((f, i) => `Research ${i + 1} (${f.task}):\n${f.text}`).join('\n\n');
  const boardTools = forGroups(tools, ROLES.board.groups);
  const results = [];
  for (const [i, t] of board.entries()) {
    if (signal?.aborted) break;
    const prompt = findings ? `${t.text}\n\nWhat the research agents found (use these exact facts):\n${findings}` : t.text;
    const r = await agentImpl({ model, settings, system, prompt, tools: boardTools.length ? boardTools : tools, approve, onEvent: tag(`board ${i + 1}`), signal, maxSteps });
    results.push(r.text);
  }
  const text = [...(board.length ? [] : found.map((f) => f.text)), ...results].filter(Boolean).join('\n\n') || findings;
  return { text, via: 'team', tasks, ms: Date.now() - t0 };
}
