/**
 * .omniws: the whole app in one JSON file — windows and their contents, camera, meetings, tasks,
 * AI components, MCP server list, settings, and every dataset as rules (never raw cells).
 * API keys and MCP tokens are never written. Import validates before replacing anything.
 */
import { serializeDatasets, hydrateDatasets } from '../state/datasets.js';

export const OMNIWS_FORMAT = 'omniws';
export const OMNIWS_VERSION = 1;
export const OMNIWS_MIME = 'application/vnd.omniworkspace+json';
const SECRET = /(api[_-]?key|token|secret|password|authorization)/i;

function scrub(value, depth = 0) {
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SECRET.test(k) && k !== 'tokens') continue;
    out[k] = scrub(v, depth + 1);
  }
  return out;
}

export function buildOmniws(state, { edition = 'server', now = new Date() } = {}) {
  const { theme, apiUrl, handMode, ai } = state.settings || {};
  return scrub({
    format: OMNIWS_FORMAT,
    version: OMNIWS_VERSION,
    app: 'Omni Workspace',
    edition,
    exportedAt: now.toISOString(),
    workspace: {
      windows: state.windows,
      camera: state.camera,
      meetings: state.meetings || [],
      tasks: state.tasks || [],
      twin: state.twin ? { name: state.twin.name, mode: state.twin.mode, workWhilePresent: !!state.twin.workWhilePresent, speak: state.twin.speak !== false, jobs: (state.twin.jobs || []).map(({ pending, ...j }) => j) } : undefined, // the avatar photo is never exported
      aiComponents: state.aiComponents || [],
      mcpServers: (state.mcpServers || []).filter((m) => !m.once).map(({ id, name, url, enabled, protocol }) => ({ id, name, url, enabled, ...(protocol ? { protocol } : {}) })),
      settings: { theme, apiUrl, handMode, ai },
      datasets: serializeDatasets(Object.keys(state.datasets || {})),
    },
  });
}

export function omniwsText(state, opts) {
  return JSON.stringify(buildOmniws(state, opts));
}

/** Parse and validate; returns a state patch for the 'hydrate' action. Throws a readable Error. */
export function parseOmniws(text) {
  let doc;
  try {
    doc = typeof text === 'string' ? JSON.parse(text) : text;
  } catch {
    throw new Error('Not a JSON file.');
  }
  if (!doc || doc.format !== OMNIWS_FORMAT) throw new Error('Not an .omniws workspace file.');
  if (!Number.isInteger(doc.version) || doc.version > OMNIWS_VERSION) throw new Error(`Workspace file version ${doc.version} is newer than this app supports (${OMNIWS_VERSION}).`);
  const w = doc.workspace || {};
  const arr = (x) => (Array.isArray(x) ? x : []);
  const windows = arr(w.windows).filter((x) => x && typeof x.id === 'string' && typeof x.kind === 'string' && [x.x, x.y, x.w, x.h].every(Number.isFinite));
  const metas = hydrateDatasets(w.datasets && typeof w.datasets === 'object' ? w.datasets : {});
  return {
    windows: windows.map((x) => ({ ...x, props: x.props && typeof x.props === 'object' ? x.props : {} })),
    camera: w.camera && [w.camera.x, w.camera.y, w.camera.zoom].every(Number.isFinite) ? w.camera : { x: 0, y: 0, zoom: 1 },
    meetings: arr(w.meetings).filter((m) => m && Number.isFinite(m.start)),
    tasks: arr(w.tasks).filter((t) => t && typeof t.title === 'string'),
    ...(w.twin && typeof w.twin === 'object' ? { twin: { name: String(w.twin.name || 'My twin').slice(0, 40), mode: w.twin.mode === 'auto' ? 'auto' : 'approve', workWhilePresent: !!w.twin.workWhilePresent, speak: w.twin.speak !== false, jobs: arr(w.twin.jobs).filter((j) => j && typeof j.title === 'string').map((j) => ({ ...j, status: ['done', 'declined', 'failed'].includes(j.status) ? j.status : 'queued', pending: null })) } } : {}),
    aiComponents: arr(w.aiComponents).filter((c) => c && typeof c.name === 'string'),
    mcpServers: arr(w.mcpServers).filter((s) => s && /^https?:\/\//.test(s.url || '')),
    settingsPatch: w.settings && typeof w.settings === 'object' ? w.settings : {},
    datasets: Object.fromEntries(metas.map((m) => [m.id, m])),
    nextZ: windows.reduce((z, x) => Math.max(z, (x.z || 0) + 1), 1),
    edition: doc.edition,
    exportedAt: doc.exportedAt,
  };
}
