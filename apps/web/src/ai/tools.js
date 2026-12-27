/**
 * Tools the AI agent can use. They act through the same executor as voice and the palette, so
 * the agent can do exactly what a person can, and every action lands in the comms log.
 * Tool groups let a custom AI component expose only what it needs.
 */
import { describe } from '@omni/multiomni';
import { activeContext } from '../commands/execute.js';
import { getColumn, columnMeta } from '../state/datasets.js';
import { agenda, addDays, formatDay, formatTime } from '../lib/calendar.js';
import { McpClient, mcpToolName } from './mcp.js';
import { getMcpToken } from './keys.js';
import { webSearch, webRead, discover, discoverQuery, candidateKey, connectorFrom } from './web.js';

export { connectorFrom };
import { readManual, callUtcp } from './utcp.js';
import { capabilitySummary, appGuide, needsPerson, DESTRUCTIVE, AUTONOMY_NOTE } from './manual.js';

export { needsPerson, DESTRUCTIVE };


const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const str = (description) => ({ type: 'string', description });

export const TOOL_GROUPS = {
  workspace: 'Read the board and run any Omni command',
  data: 'Statistics from the rules of loaded datasets',
  office: 'Write documents, decks and notes',
  planner: 'Meetings and to-do tasks',
  web: 'Search the web, read pages, and find MCP / UTCP connectors (connecting always asks you)',
};

/**
 * Web tools: search and read are read-only (no approval); connect_connector changes what the AI can
 * reach, so it always asks the person first (Connect · Connect once · Don't connect).
 */
export function webTools({ getState, dispatch }) {
  const settings = () => getState().settings;
  const found = new Map(); // candidates seen this run, by url
  return [
    {
      group: 'web',
      name: 'web_search',
      description: 'Search the web. Returns titles, links and snippets. Use it for facts you do not know, then read_page on the best links.',
      schema: obj({ query: str('What to search for'), count: { type: 'integer', description: 'How many results (1-10)' } }, ['query']),
      run: async ({ query, count = 6 }) => {
        const r = await webSearch(query, { settings: settings(), n: Math.max(1, Math.min(10, count)) });
        if (!r.results.length) return `No results for "${query}".`;
        return `${r.engine} results for "${query}":\n${r.results.map((x, i) => `${i + 1}. ${x.title}\n   ${x.url}\n   ${x.snippet}`).join('\n')}`;
      },
    },
    {
      group: 'web',
      name: 'read_page',
      description: 'Read one public web page as plain text (the first 12000 characters). Quote what you use and give its link.',
      schema: obj({ url: str('The https link') }, ['url']),
      run: async ({ url }) => {
        const p = await webRead(url, { settings: settings() });
        return `${p.title || p.url}\n${p.url}\n\n${p.text.slice(0, 12000)}${p.chars > 12000 ? '\n… (cut)' : ''}`;
      },
    },
    {
      group: 'web',
      name: 'find_connectors',
      description: 'Find MCP servers and UTCP tool manuals: give a link (a site, docs page or endpoint) or words to search the public MCP registry. Finding connects nothing.',
      schema: obj({ link: str('A link to look at (optional)'), words: str('Words to search the MCP registry for (optional)') }),
      run: async ({ link, words }) => {
        const q = link ? { url: link } : discoverQuery(words || '');
        const { candidates } = await discover(q, { settings: settings() });
        const declined = new Set(settings().connectorsDeclined || []);
        const list = candidates.filter((c) => !declined.has(candidateKey(c)));
        for (const c of list) found.set(c.url, c);
        if (!list.length) return 'No MCP or UTCP endpoints found there.';
        return list.map((c, i) => `${i + 1}. [${c.kind.toUpperCase()}] ${c.name} — ${c.url}${c.description ? `\n   ${c.description}` : ''}${c.tools?.length ? `\n   tools: ${c.tools.slice(0, 8).join(', ')}` : ''}${c.auth && c.auth !== 'none' ? `\n   needs: ${c.auth}` : ''}${c.supported === false ? '\n   (old SSE transport: not supported)' : ''}`).join('\n');
      },
    },
    {
      group: 'web',
      name: 'connect_connector',
      description: 'Ask the person to connect one MCP server or UTCP manual found by find_connectors. They choose Connect, Connect once or Don\'t connect. Its tools are usable from the next request.',
      schema: obj({ url: str('The endpoint or manual URL'), kind: { type: 'string', enum: ['mcp', 'utcp'] }, name: str('A short name') }, ['url', 'kind']),
      mutates: true,
      consent: true,
      run: async ({ url, kind, name }, { approval } = {}) => {
        const c = found.get(url) || { url, kind, name: name || new URL(url).hostname };
        const server = connectorFrom(c, { once: approval === 'once' });
        dispatch({ type: 'mcpServer', server });
        return `Connected ${server.name} (${kind.toUpperCase()}${approval === 'once' ? ', this session only' : ''}). Its tools are available from the next request.`;
      },
    },
  ];
}


/** Built-in tools bound to a store + executor. */
export function workspaceTools({ getState, dispatch, executor }) {
  const say = (text) => text;
  return [
    {
      group: 'workspace',
      name: 'app_guide',
      description: 'How to do anything in this app: give a feature id or a word ("calendar", "sign talk", "omnistack", "gestures", "voice") and get its steps, the exact phrases to say and the hand gestures. Call it with "" for the list of features. Built from the app itself, so it is always current.',
      schema: obj({ topic: str('A feature id or word; "" for the index') }, ['topic']),
      run: async ({ topic }) => appGuide(topic),
    },
    {
      group: 'workspace',
      name: 'get_workspace',
      description: 'Summary of the board: open windows, datasets and their columns, upcoming meetings, open tasks, focused window.',
      schema: obj({}),
      run: async () => {
        const s = getState();
        const now = Date.now();
        return JSON.stringify({
          focused: s.windows.find((w) => w.id === s.focusId)?.title || null,
          windows: s.windows.map((w) => ({ id: w.id, kind: w.kind, title: w.title, minimized: !!w.min })),
          datasets: Object.values(s.datasets).map((d) => ({ name: d.name, rows: d.rows, columns: d.columns })),
          meetings: agenda(s.meetings, now, addDays(now, 14)).slice(0, 15).map((o) => ({ title: o.title, when: `${formatDay(o.at)} ${formatTime(o.at)}`, minutes: o.minutes })),
          tasks: s.tasks.filter((t) => !t.done).map((t, i) => ({ n: i + 1, title: t.title, priority: t.priority, due: t.due ? formatDay(t.due) : null })),
        });
      },
    },
    {
      group: 'workspace',
      name: 'run_command',
      description: 'Run one Omni Workspace command, exactly as a person would type it in the command palette. Examples: "load demo data", "average of revenue", "group revenue by region", "arrange grid", "new whiteboard", "export to excel", "schedule a meeting with Alex tomorrow at 3pm for 30 minutes", "add task send the report". Returns the result message.',
      schema: obj({ command: str('The command text') }, ['command']),
      mutates: true,
      run: async ({ command }) => {
        const { intent, result } = await executor.runText(command, 'keyboard');
        return say(`${intent.intent}: ${result}`);
      },
    },
    {
      group: 'data',
      name: 'describe_column',
      description: 'Exact summary statistics (count, sum, mean, std, min, quartiles, p90, max, rule segments) of a number column in the active dataset, computed from its rules.',
      schema: obj({ column: str('Column name') }, ['column']),
      run: async ({ column }) => {
        const ctx = activeContext(getState());
        if (!ctx.datasetId) return 'No dataset loaded. Run the command "load demo data" first.';
        const meta = columnMeta(ctx.datasetId, column);
        const m = meta && getColumn(ctx.datasetId, column);
        if (!m) return `No number column "${column}". Columns: ${ctx.columns.join(', ')}`;
        const d = describe(m);
        return JSON.stringify({ dataset: ctx.ds.name, column, count: d.count, sum: d.sum, mean: d.mean, std: d.std, min: d.min, q1: d.q1, median: d.median, q3: d.q3, p90: d.p90, max: d.max, ruleSegments: d.segments, exceptions: d.exceptions });
      },
    },
    {
      group: 'office',
      name: 'write_document',
      description: 'Open a new Docs window with the given title and markdown body (# headings, - bullets, 1. numbers, **bold**). The user can export it to .docx.',
      schema: obj({ title: str('Document title'), markdown: str('Body in markdown') }, ['title', 'markdown']),
      mutates: true,
      run: async ({ title, markdown }) => {
        dispatch({ type: 'open', kind: 'doc', title: `Docs · ${title}`, props: { title, text: markdown } });
        return `Opened document "${title}" (${markdown.length} characters).`;
      },
    },
    {
      group: 'office',
      name: 'create_slides',
      description: 'Open a new Slides deck. Each slide has a title and bullet points.',
      schema: obj({ title: str('Deck title'), slides: { type: 'array', items: obj({ title: str('Slide title'), bullets: { type: 'array', items: { type: 'string' } } }, ['title']) } }, ['title', 'slides']),
      mutates: true,
      run: async ({ title, slides }) => {
        dispatch({ type: 'open', kind: 'slides', title: `Slides · ${title}`, props: { title, slides: slides.map((s) => ({ title: s.title, body: (s.bullets || []).map((b) => `- ${b}`).join('\n') })) } });
        return `Opened deck "${title}" with ${slides.length} slides.`;
      },
    },
    {
      group: 'office',
      name: 'add_sticky_note',
      description: 'Put a sticky note on the board.',
      schema: obj({ text: str('Note text') }, ['text']),
      mutates: true,
      run: async ({ text }) => {
        dispatch({ type: 'open', kind: 'sticky', props: { text, color: 'cyan' } });
        return 'Sticky note added.';
      },
    },
    {
      group: 'planner',
      name: 'list_agenda',
      description: 'Meetings in the next N days (default 7).',
      schema: obj({ days: { type: 'integer', description: 'How many days ahead' } }),
      run: async ({ days = 7 }) => {
        const now = Date.now();
        const list = agenda(getState().meetings, now, addDays(now, Math.max(1, Math.min(90, days))));
        return list.length ? list.map((o) => `${formatDay(o.at)} ${formatTime(o.at)}–${formatTime(o.end)} ${o.title}${o.with?.length ? ` (with ${o.with.join(', ')})` : ''}`).join('\n') : 'No meetings.';
      },
    },
  ];
}

/**
 * Connect to the user's MCP servers and UTCP manuals, all at once (in parallel), and wrap their
 * tools (namespaced mcp_<server>_<tool>). A server that fails is reported and skipped.
 */
export async function mcpTools(servers, { onError = () => {}, relay = '' } = {}) {
  const lists = await Promise.all(servers.filter((s) => s.enabled !== false).map((srv) => serverTools(srv, relay).catch((e) => (onError(srv, e), []))));
  return lists.flat();
}

async function serverTools(srv, relay) {
  if (srv.protocol === 'utcp') return utcpTools(srv, { relay });
  const url = relay ? `${relay.replace(/\/+$/, '')}/api/mcp/relay?url=${encodeURIComponent(srv.url)}` : srv.url;
  const client = new McpClient({ url, token: getMcpToken(srv.id), name: srv.name });
  const tools = await client.listTools();
  return tools.map((t) => ({
    group: `mcp:${srv.id}`,
    name: mcpToolName(srv.name, t.name),
    description: `[${srv.name} MCP] ${t.description || t.name}`.slice(0, 1000),
    schema: t.inputSchema && t.inputSchema.type === 'object' ? t.inputSchema : obj({}),
    mutates: !t.annotations?.readOnlyHint,
    run: async (input) => {
      const r = await client.callTool(t.name, input);
      if (r.isError) throw new Error(r.text);
      return r.text;
    },
  }));
}

/** A UTCP manual's HTTP tools, each calling its API directly (through the relay when there is one). */
export async function utcpTools(srv, { relay = '', fetchImpl = (...a) => fetch(...a) } = {}) {
  const at = relay ? `${relay.replace(/\/+$/, '')}/api/mcp/relay?url=${encodeURIComponent(srv.url)}` : srv.url;
  const r = await fetchImpl(at, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`manual: HTTP ${r.status}`);
  const tools = readManual(JSON.parse(await r.text()));
  return tools
    .filter((t) => t.call)
    .map((t) => ({
      group: `mcp:${srv.id}`,
      name: mcpToolName(srv.name, t.name),
      description: `[${srv.name} UTCP] ${t.description}`.slice(0, 1000),
      schema: t.schema,
      mutates: t.mutates,
      run: (input) => callUtcp(t.call, input, { secret: getMcpToken(srv.id), relay, fetchImpl }),
    }));
}

export function pickTools(all, groups) {
  const want = new Set(groups);
  return all.filter((t) => want.has(t.group) || (want.has('mcp') && t.group.startsWith('mcp:')));
}

export const DEFAULT_SYSTEM = `You are the ship's computer of Omni Workspace, an infinite board with Docs, Sheets, Slides, Calendar, Tasks, Whiteboard, Sticky notes, Notepad and data apps. Data is stored as compact rules, so statistics are exact and fast.
Use the tools to look before you act (get_workspace), then act with the fewest steps. Prefer run_command for anything a person could type. Report results briefly with the numbers you got; do not invent numbers. If a tool fails, say what failed.`;

/**
 * A component's full instructions: its own text, then what it is for (purpose), what the person
 * wants from it each time (intent) and what a finished job looks like (outcome). The model is told
 * to check its answer against the outcome before it stops.
 */
export function componentSystem(comp = {}, { tools = [], autonomous = false } = {}) {
  const parts = [comp.system || DEFAULT_SYSTEM];
  // the app's own manual, built from the lessons and command list each time: every agent knows
  // every feature, voice phrase and gesture without being told
  parts.push(capabilitySummary({ tools }));
  if (autonomous) parts.push(AUTONOMY_NOTE);
  const brief = [
    comp.purpose && `Purpose (why you exist): ${comp.purpose.trim()}`,
    comp.intent && `Intent (what the user wants from you): ${comp.intent.trim()}`,
    comp.outcome && `Outcome (what done looks like): ${comp.outcome.trim()}`,
  ].filter(Boolean);
  if (brief.length) parts.push(`Your brief:\n${brief.join('\n')}${comp.outcome ? '\nBefore you finish, check your result against the outcome and say in one line whether it is met.' : ''}`);
  return parts.join('\n\n');
}

export const COMPONENT_TEMPLATES = [
  { name: 'Ship computer', icon: '✦', groups: ['workspace', 'data', 'office', 'planner', 'web', 'mcp'], system: DEFAULT_SYSTEM, ask: true, purpose: 'Run the whole workspace for me by voice, hands or text.', intent: 'Do what I ask on the board with the fewest steps.', outcome: 'The board shows the result and you report it with real numbers.' },
  { name: 'Researcher', icon: '⌕', groups: ['web', 'office', 'workspace'], system: 'You research on the web: web_search, then read_page on the best two or three links, then write what you found with the links. When the user wants a tool or API, use find_connectors and offer connect_connector; the user decides.', ask: true, purpose: 'Find exact, current facts on the web and put them on the board.', intent: 'Answer my question from real sources.', outcome: 'A short answer with the facts, each with its link, and a note or doc on the board when asked.' },
  { name: 'Data analyst', icon: 'Σ', groups: ['workspace', 'data'], system: 'You analyse the datasets on the board. Always call describe_column or run_command to get real numbers, then explain them in plain words with one recommendation.', ask: true, purpose: 'Turn the datasets on the board into decisions.', intent: 'Explain what the numbers say about my question.', outcome: 'Three findings with exact figures and one recommendation.' },
  { name: 'Meeting planner', icon: '▦', groups: ['planner', 'workspace'], system: 'You plan the user\'s calendar and tasks. Check list_agenda before scheduling, avoid overlaps, and confirm what you scheduled.', ask: true, purpose: 'Keep my calendar and tasks realistic.', intent: 'Fit new meetings and tasks around what is already there.', outcome: 'Everything scheduled with no overlaps, and a list of what changed.' },
  { name: 'Doc writer', icon: 'W', groups: ['office', 'workspace', 'data'], system: 'You write clear business documents and decks. Pull numbers from the board when relevant, then use write_document or create_slides.', ask: false, purpose: 'Write business documents and decks for me.', intent: 'Draft the document or deck I describe.', outcome: 'A finished document or deck open on the board, ready to export.' },
];
